/**
 * @vitest-environment jsdom
 *
 * WL1 (`../week-late`, #4654): a week's send home's record was read to lack is
 * counted as refused, by its lane and in the phone's report, and said, until
 * the person was told; and being told ends nothing but that. What the lane
 * makes of home's record is `week-sends.test.ts`'s.
 */
import { fingerprintOf, localStorageOrNull } from "@some-ui/core-utils"
import {
  keptWeeks,
  pasteStores,
  QUILLMOSS_WEEK,
  weeksSent,
} from "@some-ui/rust-rounds"
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { jobsLane } from "@/lib/home-link/jobs"
import { runningCounts } from "@/lib/home-link/running-counts"
import { rustRoundsLane } from "@/lib/home-link/rust-rounds"
import { readSent, rememberSent } from "@/lib/home-link/sent"
import { lateWord, saidLate } from "@/lib/home-link/week-late"
import { interviewSent } from "@/lib/interview-week/store"
import { RefusedRecordsNotice } from "@/components/refused-notice"

const PAIRED = { kind: "paired", id: "p1" } as const

vi.mock("@/lib/home-link/index", async (actual) => ({
  ...(await actual<object>()),
  homeLink: (): unknown => ({
    subscribe: () => (): void => undefined,
    getSnapshot: () => ({ link: { kind: "paired" } }),
  }),
  pairing: (): unknown => PAIRED,
  usePairing: (): unknown => PAIRED,
  useHomeLink: (): unknown => ({ link: { kind: "paired" } }),
}))
vi.mock("@/lib/home-link/lanes", async (actual) => ({
  ...(await actual<object>()),
  laneRun: (): unknown => ({
    getSnapshot: () => ({ running: false }),
    subscribe: () => (): void => undefined,
  }),
}))

const AT = "2026-11-18T10:05:00.000Z"
const RUST = {
  week: "2026-w47",
  at: AT,
  answers: [{ ticket: "QM-311", take: "a", recordedAt: AT }],
  passed: [],
}
const INTERVIEW = {
  week: "2026-w47",
  at: AT,
  answers: [{ question: "conflict", take: "a", recordedAt: AT }],
  reads: [],
  passed: [],
  passedReads: [],
}

const KINDS = [
  {
    kind: "rustWeeks",
    sent: RUST,
    report: "rustWeekSends",
    says: "Home didn't take 1 Rust week you sent. It stays on this phone.",
    lane: (): ReadonlyArray<number | undefined> => {
      const { waiting, refused } = renderHook(() => rustRoundsLane.useCounts())
        .result.current
      return [waiting.rustWeekSends, refused.rustWeeks]
    },
    keep: (): unknown => weeksSent(localStorage).keep(() => [RUST]),
    list: (): unknown => weeksSent(localStorage).list(),
  },
  {
    kind: "interviewWeeks",
    sent: INTERVIEW,
    report: "interviewWeekSends",
    says: "Home didn't take 1 interview week you sent. It stays on this phone.",
    lane: (): ReadonlyArray<number | undefined> => {
      const { waiting, refused } = renderHook(() => jobsLane.useCounts()).result
        .current
      return [waiting.interviewWeekSends, refused.interviewWeeks]
    },
    keep: (): unknown => interviewSent(localStorage).keep(() => [INTERVIEW]),
    list: (): unknown => interviewSent(localStorage).list(),
  },
] as const

beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe.each(KINDS)(
  "WL1: a late $kind send",
  ({ kind, sent, report, says, lane, keep, list }) => {
    const remember = (word: string): void => {
      const storage = localStorageOrNull()
      rememberSent(storage, readSent(storage, "p1"), {
        [kind]: { [`${sent.week}/${sent.at}`]: word },
      })
    }
    const counted = async (): Promise<readonly [number, number]> => {
      const counts = await runningCounts(PAIRED)
      return [counts.waiting[report] ?? 0, counts.refused[report] ?? 0]
    }

    it("counts as refused and not as waiting, only once home's record said so", async () => {
      keep()
      // The phone holds no week by that name, so takes it for open.
      expect(await counted()).toEqual([1, 0])
      expect(lane()).toEqual([1, 0])
      remember(lateWord(sent))
      expect(await counted()).toEqual([0, 1])
      expect(lane()).toEqual([0, 1])
      remember(fingerprintOf(sent))
      expect(await counted()).toEqual([0, 0])
    })

    // The page first: one put away stays so till the app next starts.
    it.each(["the page", "the notice"])(
      "is said till %s has told of it, which ends the count and touches no send",
      async (by) => {
        keep()
        remember(lateWord(sent))
        const kept = list()
        render(<RefusedRecordsNotice />)
        expect(screen.getByRole("status").textContent).toContain(says)
        act(() => {
          if (by === "the page") saidLate(kind, sent)
          else fireEvent.click(screen.getByRole("button"))
        })
        expect(screen.queryByRole("status")).toBeNull()
        expect(await counted()).toEqual([0, 0])
        expect(lane()).toEqual([0, 0])
        expect(list()).toEqual(kept)
        expect(kept).toHaveLength(1)
      }
    )

    it("isn't counted where its page said it before the lane read it", async () => {
      keep()
      saidLate(kind, sent)
      remember(lateWord(sent))
      expect(await counted()).toEqual([0, 0])
      render(<RefusedRecordsNotice />)
      expect(screen.queryByRole("status")).toBeNull()
    })
  }
)

it("WL1: nothing the Rust Rounds lane sends waits for a week that is over", async () => {
  const store = keptWeeks(localStorage)
  store.hold({
    ...store.held(),
    weeks: [
      {
        week: { ...QUILLMOSS_WEEK, id: RUST.week },
        sha256: "a".repeat(64),
        runs: {},
        ended: [],
      },
    ],
  })
  weeksSent(localStorage).keep(() => [RUST])
  pasteStores(localStorage).pastes.add({
    week: RUST.week,
    at: AT,
    text: "error[E0499]",
    note: null,
  })
  const calls: Array<string> = []
  const run = rustRoundsLane.exchange(
    (method, path) => {
      calls.push(`${method} ${path}`)
      return Promise.resolve(
        path.endsWith("/record")
          ? { status: 429, body: "{}" }
          : { status: 200, body: "{}" }
      )
    },
    { pairing: "p1", stands: () => true }
  )
  await expect(run).rejects.toThrow("did not answer")
  expect(calls[0]).toMatch(/^PUT .*\/pastes\//)
  expect(calls.at(-1)).toBe(`GET /rust-weeks/${RUST.week}/record`)
  expect(calls.filter((call) => call.endsWith("/record"))).toHaveLength(1)
})
