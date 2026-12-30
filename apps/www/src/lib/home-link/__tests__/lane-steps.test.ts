/**
 * The Jobs lane's and the Rust Rounds lane's steps (STEP1, #4340): each home
 * fails at in turn, and the others still ask home for theirs. The voice
 * lane's are in `./voice-send.test.ts`, over its own stores.
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { RoundsStore, WeeksStore } from "@some-ui/rust-rounds"
import {
  INDEXING_01,
  keptRounds,
  keptWeeks,
  weeksSent,
} from "@some-ui/rust-rounds"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { exchangeJobsLane } from "@/lib/home-link/interview"
import { exchangeRustRoundsLane } from "@/lib/home-link/rust-kept"
import type { InterviewsStore } from "@/lib/interview-week/store"
import { heldWeeks, interviewSent } from "@/lib/interview-week/store"

const phone = vi.hoisted((): { storage: KeyedStorage | null } => ({
  storage: null,
}))

vi.mock("@/lib/tenant/storage", async (actual) => ({
  ...(await actual<object>()),
  get browserLocalStorage(): KeyedStorage | null {
    return phone.storage
  },
}))
vi.mock("@/lib/jobs", () => ({ phoneJobs: (): object => ({ keeping: {} }) }))
/** The Jobs record's own exchange is `lib/jobs/__tests__/home.test.ts`'s. */
vi.mock("@/lib/jobs/home", () => ({
  exchangeJobs: (_: unknown, send: HomeCall): Promise<HomeExchanged> =>
    asked(send, "/jobs"),
}))
vi.mock("@/lib/interview-week", () => ({
  sendWaitingInterviews: (): void => undefined,
  phoneInterviews: (): InterviewsStore => heldWeeks(phone.storage),
}))
vi.mock("@/lib/rust-rounds", () => ({
  phoneRounds: (): RoundsStore => keptRounds(phone.storage),
  phoneWeeks: (): WeeksStore => keptWeeks(phone.storage),
}))
vi.mock("@/lib/home-link/serves-now", () => ({
  servesNow: (): string => "fits",
}))
/** The spans' own exchange is `./rust-spans.test.ts`'s. */
vi.mock("@/lib/home-link/rust-spans", () => ({
  sendRustSpans: (send: HomeCall): Promise<HomeExchanged> =>
    asked(send, "/work-spans"),
}))

/** A step that asks home for `path`, and fails on any answer but a `200`. */
async function asked(send: HomeCall, path: string): Promise<HomeExchanged> {
  const { status } = await send("GET", path)
  if (status === 401) return { kind: "forgotten" }
  return status === 200 ? { kind: "synced" } : { kind: "failed", why: path }
}

const LANES = [
  {
    lane: exchangeJobsLane,
    asks: ["/jobs", "/interview-weeks/2026-w47/record"],
  },
  {
    lane: exchangeRustRoundsLane,
    asks: [
      "/rust-rounds/indexing-02",
      "/rust-weeks/2026-w47/record",
      "/work-spans",
    ],
  },
]

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-11-19T00:00:00.000Z") })
  phone.storage = inMemoryStorage()
  const rounds = keptRounds(phone.storage)
  rounds.hold({
    ...rounds.held(),
    rounds: [{ ...INDEXING_01, id: "indexing-02" }],
  })
  const at = "2026-11-18T10:00:00.000Z"
  const week = "2026-w47"
  weeksSent(phone.storage).keep((all) => [
    ...all,
    { week, at, answers: [], passed: ["QM-311"] },
  ])
  interviewSent(phone.storage).keep((all) => [
    ...all,
    { week, at, answers: [], reads: [], passed: ["q1"], passedReads: [] },
  ])
})
afterEach(() => {
  vi.useRealTimers()
})

describe.each(LANES)("a lane's steps (STEP1)", ({ lane, asks }) => {
  it.each(asks)(
    "STEP1: home failing at %s holds back none of the lane's others, and the run still ends failed",
    async (fails) => {
      const calls: Array<string> = []
      const send: HomeCall = (_method, path) => {
        calls.push(path)
        return Promise.resolve(
          path === fails
            ? { status: 500, body: "" }
            : { status: 200, body: JSON.stringify({ weeks: [], rounds: [] }) }
        )
      }
      const ended = await lane(send, "p1")
      for (const path of asks) expect(calls).toContain(path)
      expect(ended.kind).toBe("failed")
    }
  )

  it.each(asks)(
    "STEP1: home forgetting this phone at %s ends the run there",
    async (at) => {
      const calls: Array<string> = []
      const send: HomeCall = (_method, path) => {
        calls.push(path)
        return Promise.resolve(
          path === at
            ? { status: 401, body: "" }
            : { status: 200, body: JSON.stringify({ weeks: [], rounds: [] }) }
        )
      }
      const ended = await lane(send, "p1")
      expect(ended).toEqual({ kind: "forgotten" })
      expect(calls.at(-1)).toBe(at)
    }
  )
})
