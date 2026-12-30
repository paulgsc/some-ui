/**
 * The Jobs record's lane (LA15, docs/learner-data-authority.md): every event
 * home does not hold yet, sent by `exchangeJobs` (`lib/jobs/home`) through
 * the one wiring (`./lanes`), which also takes in the digests home holds for
 * days the phone does not. Its record moves with each event added on this
 * phone, or home's copy taken in by a phone whose log was empty, and while a
 * notice token is owed to home (`lib/jobs/notice`), and with the files owed
 * the morning run, which an earlier day's digest taken in can add to. The phone keeps its whole log either way.
 *
 * After the record, synced or not, the interview week runs in the same lane
 * (`./interview`, IW5): its weeks come from home, and each week sent goes
 * home. A take kept for one moves the record, and asks for a run at once
 * (IW20): what home has by the deadline is what counts.
 */
import { useSyncExternalStore } from "react"
import type { HomeExchanged } from "@some-ui/core-utils"
import { fingerprintOf, fnv1a } from "@some-ui/core-utils"

import {
  interviewDesk,
  interviewsToGo,
  interviewsWaiting,
} from "@/lib/interview-week"
import { interviewGoing } from "@/lib/interview-week/home"
import { phoneJobs } from "@/lib/jobs"
import type { OutgoingFile } from "@/lib/jobs/files"
import { filesCounts, isFile, isRefusedFile } from "@/lib/jobs/files"
import { readDigests } from "@/lib/jobs/home"
import type { JobsState } from "@/lib/jobs/model"
import { SHARE_KINDS } from "@/lib/jobs/model"
import { noticeFiling } from "@/lib/jobs/notice"
import { heldSent, homeOutbox } from "@/lib/jobs/sent"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { homeVersion } from "./home-version"
import { homeLink, usePairing } from "./index"
import { exchangeJobsLane, interviewCounts } from "./interview"
import type { LaneKindCounts, LaneOf } from "./lanes"
import { heldUnder } from "./sent"
import { onHomeVersion } from "./serves-now"
import type { NotAnswered } from "./while-busy"
import { answered, askWhileBusy } from "./while-busy"

/** How often what home refused has gone again, this page load (RFA1). */
let offeredAgain = 0

/** Home runs `version`: what another version of it refused goes again. */
function homeIs(version: string): void {
  const jobs = phoneJobs()
  const { home } = jobs.keeping.state()
  const isRefused = home.refused.length + home.refusedFiles.length > 0
  if (isRefused && home.refusedBy !== version) offeredAgain += 1
  jobs.homeIs(version)
}

/**
 * The Jobs files an exchange would file now. Built again only as the record or
 * the day moves, since a long log makes them slow to build and the mark reads
 * them each time it is drawn.
 */
let built: {
  readonly state: JobsState
  readonly day: string
  readonly files: ReadonlyArray<OutgoingFile>
} | null = null
export function jobsFiles(): ReadonlyArray<OutgoingFile> {
  const { getSnapshot, keeping } = phoneJobs()
  const { state } = getSnapshot()
  const day = new Date().toDateString()
  if (built?.state !== state || built.day !== day) {
    const files = SHARE_KINDS.map(keeping.outgoing).filter(isFile)
    built = { state, day, files }
  }
  return built.files
}

export const jobsLane: LaneOf<"jobs"> = {
  id: "jobs",
  urgency: () => "awaited",
  exchange: (send, { pairing }) => exchangeJobsLane(send, pairing),
  // The log's length doubled, so a notice filing coming owed or settling
  // never lands on the value of another log length; then each interview
  // week's send going, as it is, each week with a take a run would let go, what home
  // refused going again, and each file owed the morning run.
  revision: () => {
    const { state } = phoneJobs().getSnapshot()
    const log =
      state.log.length * 2 + (noticeFiling(state.home.notice) === null ? 0 : 1)
    return fnv1a(
      [
        String(log),
        String(offeredAgain),
        // A file can come to be owed with no step added: a day's picks left
        // untouched, or one a run missed. A name taken moves nothing: a home
        // that took every name would be asked without end.
        ...jobsFiles().flatMap((file) =>
          isRefusedFile(state, file) ? [] : [`${file.kind}@${file.says}`]
        ),
        ...interviewGoing(browserLocalStorage, Date.now()).map(
          (item) => `${item.id}@${fingerprintOf(item.wire)}`
        ),
        ...interviewsWaiting(),
      ].join("|")
    )
  },
  subscribe: (listener) => {
    const jobs = phoneJobs().subscribe(listener)
    const takes = interviewDesk.phone().takes.subscribe(listener)
    const version = homeVersion()
    if (version !== null) homeIs(version)
    // A listener of its own, so another watch leaving takes only its own.
    const heard = onHomeVersion((now) => {
      homeIs(now)
    })
    return (): void => {
      jobs()
      takes()
      heard()
    }
  },
  useCounts: (): LaneKindCounts<"jobs"> => {
    const jobs = phoneJobs()
    const { state } = useSyncExternalStore(jobs.subscribe, jobs.getSnapshot)
    // A take kept or let go moves which weeks wait.
    const { takes } = interviewDesk.phone()
    useSyncExternalStore(takes.subscribe, takes.getSnapshot)
    // Read again whenever a run ends, which is when home's answers land.
    const pairing = usePairing()
    const interview = interviewCounts(
      interviewGoing(browserLocalStorage, Date.now()),
      heldUnder(browserLocalStorage, pairing),
      interviewsToGo()
    )
    const files = filesCounts(state, jobsFiles())
    return {
      held: {
        // What this phone sent and home holds: an outcome home read from mail
        // is home's own, and counting it would tick for a rejection (C1896).
        jobs: heldSent(state),
        interviewWeeks: interview.held,
        jobFiles: files.held,
      },
      refused: { jobs: state.home.refused.length, jobFiles: files.refused },
      waiting: {
        jobs: homeOutbox(state).length + files.waiting,
        interviewWeekSends: interview.waiting,
      },
      hidden: 0,
      pulled: true,
    }
  },
}

/**
 * A pull on a Jobs screen's read of this morning's picks and home's record
 * of the runs (`lib/jobs/pull`, JP1): `readDigests`' two `GET`s, as the
 * person's own read of home, ahead of the drain's turns on the pace.
 */
export const askJobsPicks = (): Promise<
  | { readonly kind: "answered"; readonly value: HomeExchanged | null }
  | NotAnswered
> =>
  askWhileBusy(() =>
    answered(
      () => homeLink().keep((send) => readDigests(phoneJobs().keeping, send)),
      (value) => ({ kind: "answered" as const, value })
    )
  )
