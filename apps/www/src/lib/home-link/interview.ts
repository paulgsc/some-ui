/**
 * The interview week's half of the Jobs lane (IW5, `./jobs`): after the Jobs
 * record, the latest send of each open week goes home, joined with home's
 * draft of the week (the weeks themselves come beside it, `./jobs-reads`)
 * (`./week-sends`, #4049), by `PUT /interview-weeks/:id/sent`. A send
 * counts as home's once home's draft holds all it says, remembered under the
 * pairing (`./sent`), so another home is sent it again. A refusal counts in
 * the run and goes again with the next. The phone lets go of nothing here.
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import { fingerprintOf, inSteps } from "@some-ui/core-utils"
import type { HomeHolds } from "@some-ui/voice-capture"
import { addStanding, weekSendKey } from "@some-ui/voice-capture"

import { sendWaitingInterviews } from "@/lib/interview-week"
import type { InterviewDraft, InterviewGoing } from "@/lib/interview-week/home"
import {
  interviewDraft,
  interviewGoing,
  weekPath,
} from "@/lib/interview-week/home"
import type { InterviewSent } from "@/lib/interview-week/spec"
import { joinInterviews } from "@/lib/interview-week/spec"
import { interviewSent, readInterviewSent } from "@/lib/interview-week/store"
import { phoneJobs } from "@/lib/jobs"
import { exchangeJobs } from "@/lib/jobs/home"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { pairing } from "./index"
import { emptyLogReport, sentOutcome } from "./leetype-log"
import type { Sent } from "./sent"
import { homeHolds, readSent, rememberSent, sentUnder } from "./sent"
import { servesNow } from "./serves-now"
import { isLate, lateWord, notRead, toSettle } from "./week-late"
import type { WeekSends } from "./week-sends"
import { sendWeeks, settleWeeks } from "./week-sends"

/** Whether `memory` says home holds `sent`, one send of a week, as it is. */
const holdsInterviewSend = (memory: Sent, sent: InterviewSent): boolean =>
  memory.interviewWeeks[weekSendKey(sent)] === fingerprintOf(sent)

/** `holdsInterviewSend` under the pairing this phone holds now: the week's port. */
export const homeHoldsInterviewSend = (sent: InterviewSent): HomeHolds =>
  homeHolds(sentUnder(browserLocalStorage, pairing()), (memory) =>
    holdsInterviewSend(memory, sent)
  )

/**
 * Of the weeks said on this phone, how many home holds as they are, and how
 * many wait: `toGo`, the weeks with a take still to go home (IW20,
 * `interviewsToGo`), and those whose send home doesn't hold, each once.
 */
export function interviewCounts(
  going: ReadonlyArray<InterviewGoing>,
  memory: Sent | null,
  toGo: ReadonlyArray<string>
): { readonly held: number; readonly waiting: number } {
  const waiting = new Set(toGo)
  const open = going.filter(
    // Its week has closed: it is counted with what home didn't take.
    ({ wire }) => !isLate(memory, "interviewWeeks", wire)
  )
  for (const { wire } of open) {
    if (memory === null || !holdsInterviewSend(memory, wire)) {
      waiting.add(wire.week)
    }
  }
  return {
    held: open.filter(({ wire }) => !waiting.has(wire.week)).length,
    waiting: waiting.size,
  }
}

/** Takes each of `going` home, joined with home's draft of its week (`./week-sends`); `serves`, home serves this build. */
export async function sendInterviews(
  send: HomeCall,
  going: ReadonlyArray<InterviewGoing>,
  storage: KeyedStorage | null,
  pairing: string,
  serves = servesNow() === "fits"
): Promise<HomeExchanged> {
  const memory = readSent(storage, pairing)
  const report = emptyLogReport()
  const heard: Record<string, string> = {}
  const as: WeekSends<InterviewSent, InterviewDraft> = {
    path: weekPath,
    draft: interviewDraft,
    join: ({ asks }, theirs, mine) => joinInterviews(theirs, mine, asks),
    read: readInterviewSent,
    moments: ({ answers, reads }) =>
      [...answers, ...reads].map((take) => take.recordedAt),
    held: (sent) =>
      heard[weekSendKey(sent)] === fingerprintOf(sent) ||
      holdsInterviewSend(memory, sent),
    hear: (sent) => {
      heard[weekSendKey(sent)] = fingerprintOf(sent)
    },
    add: (stands, mine) => addStanding(interviewSent(storage), stands, mine),
    told: (sent) => sent,
    late: (sent) => {
      heard[weekSendKey(sent)] = lateWord(sent)
    },
    unread: (sent) => notRead(pairing, "interviewWeeks", sent),
    takesOver: serves,
  }
  try {
    await sendWeeks(
      going
        .map(({ wire }) => wire)
        .filter((sent) => !isLate(memory, "interviewWeeks", sent)),
      as,
      send,
      report
    )
    await settleWeeks(
      toSettle(
        "interviewWeeks",
        interviewSent(storage).list() ?? [],
        going.map(({ wire }) => wire),
        memory,
        (sent) => holdsInterviewSend(memory, sent)
      ),
      as,
      send,
      report
    )
  } finally {
    rememberSent(storage, memory, { interviewWeeks: heard })
  }
  return sentOutcome(report)
}

/**
 * The Jobs lane's run (`./jobs`), under `pairing`: what an interview week
 * still has waiting is let go (IW20), then the Jobs record, then the interview
 * week's sends. None needs one before it (STEP1, core-utils'
 * `steps`): a send waits for no other failure, since home refuses it once its
 * week's deadline has passed.
 */
export async function exchangeJobsLane(
  send: HomeCall,
  pairing: string
): Promise<HomeExchanged> {
  sendWaitingInterviews()
  return inSteps([
    (): Promise<HomeExchanged> => exchangeJobs(phoneJobs().keeping, send),
    (): Promise<HomeExchanged> =>
      sendInterviews(
        send,
        interviewGoing(browserLocalStorage, Date.now()),
        browserLocalStorage,
        pairing
      ),
  ])
}
