/**
 * The interview week's half of the Jobs lane (IW5, `./jobs`): after the Jobs
 * record, the weeks home holds come to this phone
 * (`lib/interview-week/home`'s `exchangeInterviewWeeks`), then the latest send
 * of each open week goes home, joined with home's draft of the week
 * (`./week-sends`, #4049), one `PUT /interview-weeks/:id/sent` each. A send
 * counts as home's once home's draft holds all it says, remembered under the
 * pairing (`./sent`), so another home is sent it again. A refusal counts in
 * the run and goes again with the next. Last, the audio of a closed week's
 * takes home says it keeps leaves this phone (`./interview-audio`, IA1).
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import type { HomeHolds } from "@some-ui/voice-capture"
import { addStanding, weekSendKey } from "@some-ui/voice-capture"

import { interviewDesk, phoneInterviews } from "@/lib/interview-week"
import type { InterviewDraft, InterviewGoing } from "@/lib/interview-week/home"
import {
  exchangeInterviewWeeks,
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
import { letGoQuestions } from "./interview-audio"
import { emptyLogReport, sentOutcome } from "./leetype-log"
import type { Sent } from "./sent"
import {
  fingerprintOf,
  homeHolds,
  readSent,
  rememberSent,
  sentUnder,
} from "./sent"
import { heldIds } from "./voice-held"
import { sendWeeks } from "./week-sends"

/** Whether `memory` says home holds `sent`, one send of a week, as it is. */
const holdsInterviewSend = (memory: Sent, sent: InterviewSent): boolean =>
  memory.interviewWeeks[weekSendKey(sent)] === fingerprintOf(sent)

/** `holdsInterviewSend` under the pairing this phone holds now: the week's port. */
export const homeHoldsInterviewSend = (sent: InterviewSent): HomeHolds =>
  homeHolds(sentUnder(browserLocalStorage, pairing()), (memory) =>
    holdsInterviewSend(memory, sent)
  )

/** Of the sends going now, how many home holds as they are, and how many wait. */
export function interviewCounts(
  going: ReadonlyArray<InterviewGoing>,
  memory: Sent | null
): { readonly held: number; readonly waiting: number } {
  const held = going.filter(
    (item) => memory !== null && holdsInterviewSend(memory, item.wire)
  )
  return { held: held.length, waiting: going.length - held.length }
}

/** Takes each of `going` home, joined with home's draft of its week (`./week-sends`). */
export async function sendInterviews(
  send: HomeCall,
  going: ReadonlyArray<InterviewGoing>,
  storage: KeyedStorage | null,
  pairing: string
): Promise<HomeExchanged> {
  const memory = readSent(storage, pairing)
  const report = emptyLogReport()
  const heard: Record<string, string> = {}
  try {
    await sendWeeks<InterviewSent, InterviewDraft>(
      going.map(({ wire }) => wire),
      {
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
        add: (stands, mine) =>
          addStanding(interviewSent(storage), stands, mine),
      },
      send,
      report
    )
  } finally {
    rememberSent(storage, memory, { interviewWeeks: heard })
  }
  return sentOutcome(report)
}

/** The interview week's run, under `pairing`: its weeks, then its sends. */
async function exchangeInterview(
  send: HomeCall,
  pairing: string
): Promise<HomeExchanged> {
  const done = await exchangeInterviewWeeks(phoneInterviews(), send)
  if (done.kind !== "synced") return done
  const sent = await sendInterviews(
    send,
    interviewGoing(browserLocalStorage, Date.now()),
    browserLocalStorage,
    pairing
  )
  if (sent.kind === "synced") {
    await letGoQuestions(
      {
        desk: interviewDesk,
        holds: heldIds(),
        weeks: phoneInterviews().held(),
        storage: browserLocalStorage,
        now: Date.now(),
      },
      send
    )
  }
  return sent
}

/** The Jobs lane's run (`./jobs`): the Jobs record, then, once synced, the interview week. */
export async function exchangeJobsLane(
  send: HomeCall,
  pairing: string
): Promise<HomeExchanged> {
  const done = await exchangeJobs(phoneJobs().keeping, send)
  return done.kind === "synced" ? exchangeInterview(send, pairing) : done
}
