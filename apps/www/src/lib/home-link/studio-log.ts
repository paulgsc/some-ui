/**
 * The Studio part of the one drain (`./drain`, LA15; STUDIO ST9): each
 * sitting of the phone's time log that home does not hold as it is now, one
 * PUT per event, then one read of the sitting back, compared event by event,
 * as LeetType's sessions go (`./leetype-log`); then each sitting's answer to
 * "How did that go?" that home does not hold yet, one PUT each
 * (paulgsc/server `routes::studio_log`). Phone to home only. The phone keeps
 * its whole time log; an answer leaves once home holds it.
 *
 * **SFL1 (promise): an answer leaves the phone only once home gives that very
 * answer back.**
 * - _Claim:_ an answer to how a sitting went leaves this phone once home
 *   answers its write with the answer as it was sent, while the phone is still
 *   paired with that home, and never otherwise; its sitting is still never
 *   answered twice.
 * - _Family:_ home's answer (the same one back, another, none it can read, a
 *   refusal, no answer, the run ending after it) × the pairing (still that
 *   home's, another's, none) × the answer (sent before this and noted as held,
 *   changed here since, of a sitting its project no longer names) × the phone
 *   storing the let-go or not.
 * - _Proof:_ `__tests__/studio-log.test.ts`, and soundbites'
 *   `lib/project/__tests__/store.test.ts` (what is left in its place).
 * - _Tolerance:_ an answer whose sitting its project no longer names is never
 *   sent, so it stays.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { canonicalJson, readAs } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { Friction, Project, Sitting, TimeEvent } from "@some-ui/soundbites"

import { z } from "zod"

import type { studioKeeping } from "@/lib/studio-keeping"

import type { EventLog, LogReport, TakenEvents } from "./leetype-log"
import { bucketOf, logRequests, sendLogs } from "./leetype-log"
import type { Sent } from "./sent"
import { digestOf } from "./sent"
import { answerOrEnd } from "./shelf"

/** A sitting's answer, as home keeps it. */
export type StudioReport = {
  readonly id: string
  readonly at: string
  readonly sitting: string
  readonly kind: "record"
  readonly how: "smooth" | "some_snags" | "rough"
  readonly cause?: string
  readonly shot?: string
}

/** What a send carries of Studio's record. */
export type StudioGoing = {
  readonly sittings: ReadonlyArray<EventLog>
  readonly reports: ReadonlyArray<StudioReport>
  /** Lets these go, which home gave back as they were sent (SFL1). */
  readonly letGo: (held: ReadonlyArray<StudioReport>) => Promise<void>
}

/** Nothing of Studio's to send. */
export const NO_STUDIO: StudioGoing = {
  sittings: [],
  reports: [],
  letGo: () => Promise.resolve(),
}

const HOW = {
  smooth: "smooth",
  snags: "some_snags",
  rough: "rough",
} as const satisfies Record<Friction["went"], StudioReport["how"]>

/** Each sitting of `events`, in the order first logged. */
function sittingsOf(events: ReadonlyArray<TimeEvent>): Array<EventLog> {
  const sittings = new Map<string, Array<TimeEvent>>()
  for (const event of events) {
    sittings.set(event.sitting, [...(sittings.get(event.sitting) ?? []), event])
  }
  return [...sittings].map(([name, logged]) => ({ name, events: logged }))
}

/**
 * Each answer as home is told it, named by its sitting as the time log
 * names it (`keyOf`, soundbites' `sittingKey`); an answer whose sitting the
 * projects no longer name is left out.
 */
function reportsOf(
  friction: ReadonlyArray<Friction>,
  projects: ReadonlyArray<Project>,
  keyOf: (sitting: Sitting) => string
): Array<StudioReport> {
  return friction.flatMap((answer) => {
    const sitting = projects
      .find((project) => project.id === answer.project)
      ?.sittings.find((each) => each.id === answer.sitting)
    if (sitting === undefined) return []
    const key = keyOf(sitting)
    return [
      {
        id: key,
        at: answer.at,
        sitting: key,
        kind: "record",
        how: HOW[answer.went],
        ...(answer.gotInTheWay === null ? {} : { cause: answer.gotInTheWay }),
        ...(answer.shot === null ? {} : { shot: answer.shot }),
      },
    ]
  })
}

/**
 * What of Studio's record goes home: each sitting home does not hold as it is
 * now, and every answer still here. One an earlier build noted as held goes
 * once more, for home to give it back.
 */
export function studioToSend(
  events: ReadonlyArray<TimeEvent>,
  reports: ReadonlyArray<StudioReport>,
  sent: Sent
): Omit<StudioGoing, "letGo"> {
  return {
    sittings: sittingsOf(events).filter(
      (sitting) => sent.studio[sitting.name] !== digestOf(sitting)
    ),
    reports,
  }
}

/** The requests a send of `sittings` takes, `took` being what home has of them (`logRequests`). */
export const sittingRequests = (
  sittings: ReadonlyArray<EventLog>,
  took: Readonly<Record<string, string>>
): number => logRequests(sittings, sittingPath, took)

const sittingPath = (sitting: string): string =>
  `/studio/sittings/${encodeURIComponent(sitting)}/events`

const Written = z.object({
  report: z.object({ cause: z.unknown(), shot: z.unknown() }).loose(),
})

/** Whether home's answer gives `report` back as it was sent; what neither says is null there. */
function givesBack(body: string, report: StudioReport): boolean {
  const kept = readAs(Written, body)?.report
  const whole = { cause: null, shot: null, voice: null }
  return (
    kept !== undefined &&
    canonicalJson({ ...whole, ...kept }) ===
      canonicalJson({ ...whole, ...report })
  )
}

/**
 * Sends `going` through `send`, into `report` (a sitting refused or read
 * back otherwise is counted as LeetType's sessions are); `held` hears each
 * sitting `sent.studio` should remember, and `taken` each sitting's events
 * home took. The answers home gave back leave the phone, however it ended.
 */
export async function sendStudio(
  going: StudioGoing,
  send: HomeCall,
  report: LogReport,
  held: (key: string, digest: string) => void,
  taken: TakenEvents
): Promise<void> {
  await sendLogs(going.sittings, sittingPath, send, report, held, taken)
  if (report.forgotten || report.unreachable) return
  const back: Array<StudioReport> = []
  try {
    await sendReports(going.reports, send, report, (answer) => {
      back.push(answer)
    })
  } finally {
    if (back.length > 0) await going.letGo(back)
  }
}

/** Puts each of `reports`; `held` hears each home gave back as it was sent. */
async function sendReports(
  reports: ReadonlyArray<StudioReport>,
  send: HomeCall,
  report: LogReport,
  held: (answer: StudioReport) => void
): Promise<void> {
  for (const answer of reports) {
    const sent = await answerOrEnd(
      send,
      report,
      "PUT",
      `/studio/friction/${encodeURIComponent(answer.id)}`,
      JSON.stringify(answer)
    )
    if (sent === null) return
    const bucket = bucketOf(sent.status)
    if (bucket === "held" && !givesBack(sent.body, answer)) {
      report.differs += 1
      continue
    }
    report[bucket] += 1
    if (bucket === "held") held(answer)
  }
}

/** Studio's answers to how each sitting went, as home is told them. */
export async function studioReportsOnPhone(
  studio: Exclude<ReturnType<typeof studioKeeping>, null>
): Promise<Array<StudioReport>> {
  const [list, friction] = await Promise.all([
    studio.store.list(),
    studio.store.friction(),
  ])
  return reportsOf(friction, list, studio.sittingKey)
}

/**
 * Lets go of the answers behind `held`, which the home of the run gave back,
 * while its word still `stands` (HP1): each as it was sent, so one changed
 * here since stays. One the phone couldn't let go goes home again next run.
 */
export async function letGoReports(
  studio: Exclude<ReturnType<typeof studioKeeping>, null>,
  held: ReadonlyArray<StudioReport>,
  stands: () => boolean
): Promise<void> {
  try {
    const [list, friction] = await Promise.all([
      studio.store.list(),
      studio.store.friction(),
    ])
    const back = new Set(held.map(canonicalJson))
    const answers = friction.filter((answer) =>
      reportsOf([answer], list, studio.sittingKey).some((report) =>
        back.has(canonicalJson(report))
      )
    )
    if (answers.length > 0 && stands())
      await studio.store.letGoFriction(answers)
  } catch (error) {
    reportFailure({
      port: "studio: answers home holds",
      error: toIntentError(error),
    })
  }
}
