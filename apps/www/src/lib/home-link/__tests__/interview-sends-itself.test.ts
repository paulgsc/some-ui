/**
 * @vitest-environment jsdom
 *
 * IW20 (#3305) over the phone's own desk and the Jobs lane's run: a take kept
 * while no page of its week showed goes home at the lane's next run, in a send
 * of its week, and one of a closed week goes in none.
 */
import type { HomeAnswer } from "@some-ui/core-utils"
import { placeWhy } from "@some-ui/core-utils"
import { NO_HOME, placeOfTake } from "@some-ui/voice-capture"
import { renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { exchangeJobsLane } from "@/lib/home-link/interview"
import { jobsLane } from "@/lib/home-link/jobs"
import { runningCounts } from "@/lib/home-link/running-counts"
import {
  interviewDesk,
  interviewsToGo,
  phoneInterviewPorts,
  phoneInterviews,
} from "@/lib/interview-week"
import { STEP, WEEK } from "@/lib/interview-week/__tests__/fixture"
import { createInterviewWeek } from "@/lib/interview-week/runtime"
import type { InterviewSent } from "@/lib/interview-week/spec"
import { interviewSent, TAKES_KEY } from "@/lib/interview-week/store"
import { seededList } from "@/lib/takes-desk/__tests__/desk"

// The Jobs record's half of the lane is its own test's.
vi.mock("@/lib/jobs/home", async (actual) => ({
  ...(await actual<object>()),
  exchangeJobs: (): Promise<unknown> => Promise.resolve({ kind: "synced" }),
}))

const NONE: HomeAnswer = { status: 404, body: "{}" }

/** One run of the lane; the bodies it sent, by path. */
async function run(): Promise<ReadonlyArray<string>> {
  const puts: Array<string> = []
  await exchangeJobsLane((method, path) => {
    if (path === "/interview-weeks") {
      return Promise.resolve({ status: 200, body: '{"weeks":[]}' })
    }
    if (path.endsWith("/record")) {
      const body = JSON.stringify({
        closed: false,
        sent: null,
        questions: WEEK.questions.map(({ id }) => ({
          question: id,
          take: null,
          recordedAt: null,
        })),
        cards: WEEK.cards.map(({ id }) => ({
          card: id,
          take: null,
          recordedAt: null,
        })),
      })
      return Promise.resolve({ status: 200, body })
    }
    if (method === "PUT") puts.push(path)
    return Promise.resolve(NONE)
  }, "p1")
  return puts
}

const waits = (): ReadonlyArray<true | undefined> =>
  interviewDesk
    .phone()
    .takes.getSnapshot()
    .map((take) => take.waits)

/** How many interview weeks wait, by the lane's count and by the phone's report (WOR1). */
async function counted(): Promise<ReadonlyArray<number | undefined>> {
  const { result, unmount } = renderHook(() => jobsLane.useCounts())
  const lane = result.current.waiting.interviewWeekSends
  unmount()
  const { waiting } = await runningCounts({ kind: "paired", id: "p1" })
  return [lane, waiting.interviewWeekSends]
}

describe("a take kept with no page showing (IW20)", () => {
  beforeEach(() => {
    localStorage.clear()
    phoneInterviews().hold({
      weeks: [{ week: WEEK, sha256: "a".repeat(64) }],
      unread: [],
    })
    seededList(TAKES_KEY, Number.POSITIVE_INFINITY).add({
      id: "left",
      line: `${WEEK.id}:conflict`,
      takenAt: Date.parse("2026-11-18T18:00:00Z"),
      durationMs: 40_000,
      mimeType: "audio/webm",
      waits: true,
    })
    interviewDesk.phone().recount()
  })

  it("goes at the lane's next run, in a send of its week", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const before = jobsLane.revision()
    expect(waits()).toEqual([true])
    expect(await counted()).toEqual([1, 1])
    expect(await run()).toEqual(["/interview-weeks/2026-w47/sent"])
    expect(waits()).toEqual([undefined])
    const [sent] = interviewSent(localStorage).list() ?? []
    expect(sent.answers).toMatchObject([{ question: "conflict", take: "left" }])
    expect(jobsLane.revision()).not.toBe(before)
    vi.useRealTimers()
  })

  it("is sent though a build before let it go alone, and one of another session beside it", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    phoneInterviews().hold({
      weeks: [
        { week: WEEK, sha256: "a".repeat(64) },
        { week: STEP, sha256: "b".repeat(64) },
      ],
      unread: [],
    })
    const list = seededList(TAKES_KEY, Number.POSITIVE_INFINITY)
    list.remove(["left"])
    const take = {
      takenAt: Date.parse("2026-11-18T18:00:00Z"),
      durationMs: 40_000,
      mimeType: "audio/webm",
    }
    list.add({ ...take, id: "gone", line: `${WEEK.id}:conflict` })
    const [asked] = STEP.questions
    list.add({
      ...take,
      id: "step",
      line: `${STEP.id}:${asked.id}`,
      waits: true,
    })
    interviewDesk.phone().recount()
    await run()
    const sends = interviewSent(localStorage).list() ?? []
    expect(
      sends.map(({ week, answers }) => [
        week,
        answers.map(({ take: id }) => id),
      ])
    ).toEqual([
      [WEEK.id, ["gone"]],
      [STEP.id, ["step"]],
    ])
    await run()
    expect(interviewSent(localStorage).list()).toHaveLength(2)
    vi.useRealTimers()
  })

  it("stays while its page is up, though the lane runs, and goes once it is left", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const ports = phoneInterviewPorts({
      home: NO_HOME,
      homeHolds: () => "unread",
      onHomeHolds: () => (): void => undefined,
      onLate: () => undefined,
    })
    if (ports === null) throw new Error("no week")
    const week = createInterviewWeek(ports)
    const leave = week.focus("conflict")
    const detach = week.attach()
    expect(waits()).toEqual([undefined])
    seededList(TAKES_KEY, Number.POSITIVE_INFINITY).add({
      id: "here",
      line: `${WEEK.id}:conflict`,
      takenAt: Date.now(),
      durationMs: 40_000,
      mimeType: "audio/webm",
      waits: true,
    })
    interviewDesk.phone().recount()
    await run()
    expect(waits()).toContain(true)
    // Not on home, so it waits, and its row names no Send (#4348).
    expect(await counted()).toEqual([1, 1])
    const [here] = interviewDesk.phone().takes.getSnapshot()
    const place = placeOfTake(here)
    expect(place === null ? null : placeWhy(place)).toBe(
      "It goes home once you leave its page."
    )
    leave()
    expect(waits()).toEqual([undefined, undefined])
    detach()
    expect(interviewSent(localStorage).list()).toHaveLength(2)
    vi.useRealTimers()
  })

  it.each([true, undefined])(
    "waits no more once let go, though another phone's newer take stands over it (held %s)",
    async (held) => {
      vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
      const list = seededList(TAKES_KEY, Number.POSITIVE_INFINITY)
      list.remove(["left"])
      list.add({
        id: "mine",
        line: `${WEEK.id}:conflict`,
        takenAt: Date.parse("2026-11-18T18:00:00Z"),
        durationMs: 40_000,
        mimeType: "audio/webm",
        ...(held === true ? { waits: true as const } : {}),
      })
      const theirs: InterviewSent = {
        week: WEEK.id,
        at: "2026-11-18T18:10:00.000Z",
        answers: [
          {
            question: "conflict",
            take: "theirs",
            recordedAt: "2026-11-18T18:05:00.000Z",
          },
        ],
        reads: [],
        passed: WEEK.questions
          .map(({ id }) => id)
          .filter((id) => id !== "conflict"),
        passedReads: WEEK.cards.map(({ id }) => id),
      }
      interviewSent(localStorage).keep(() => [theirs])
      interviewDesk.phone().recount()
      await run()
      expect(waits()).toEqual([undefined])
      expect(interviewsToGo()).toEqual([])
      vi.useRealTimers()
    }
  )

  it("goes in no send once its week has closed", async () => {
    vi.setSystemTime(new Date("2026-11-24T18:00:00Z"))
    expect(await run()).toEqual([])
    expect(waits()).toEqual([undefined])
    expect(interviewSent(localStorage).list()).toEqual([])
    vi.useRealTimers()
  })
})
