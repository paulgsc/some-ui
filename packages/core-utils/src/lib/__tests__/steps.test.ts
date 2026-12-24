import { describe, expect, it } from "vitest"

import type { HomeExchanged } from "@core-utils/lib/home-exchange"
import type { Step } from "@core-utils/lib/steps"
import { inSteps, onceSynced } from "@core-utils/lib/steps"

const ENDS = ["synced", "failed", "forgotten", "thrown"] as const
type End = (typeof ENDS)[number]

/** Every way `count` steps can end. */
const every = (count: number): ReadonlyArray<ReadonlyArray<End>> =>
  count === 0
    ? [[]]
    : every(count - 1).flatMap((ends) => ENDS.map((end) => [...ends, end]))

/** A step that ends as `end`, noting in `ran` that it ran. */
const step =
  (end: End, at: number, ran: Array<number>): Step =>
  () => {
    ran.push(at)
    if (end === "thrown") return Promise.reject(new Error(String(at)))
    return Promise.resolve(
      end === "failed" ? { kind: "failed", why: String(at) } : { kind: end }
    )
  }

const outcome = (run: Promise<HomeExchanged>): Promise<string> =>
  run.then(
    (ended) => (ended.kind === "failed" ? `failed ${ended.why}` : ended.kind),
    (error: unknown) => `threw ${error instanceof Error ? error.message : ""}`
  )

describe("the steps of a run (STEP1)", () => {
  it("STEP1: runs every step up to one that forgets the phone or throws, however those before it failed, and ends as the first that failed", async () => {
    for (const ends of every(4)) {
      const ran: Array<number> = []
      const ended = await outcome(
        inSteps(ends.map((end, at) => step(end, at, ran)))
      )
      const stop = ends.findIndex((e) => e === "forgotten" || e === "thrown")
      const all = ends.map((_, at) => at)
      expect(ran, ends.join()).toEqual(
        stop === -1 ? all : all.slice(0, stop + 1)
      )
      const failed = ends.indexOf("failed")
      expect(ended, ends.join()).toBe(
        stop !== -1
          ? ends[stop] === "forgotten"
            ? "forgotten"
            : `threw ${String(stop)}`
          : failed === -1
            ? "synced"
            : `failed ${String(failed)}`
      )
    }
  })

  it("STEP1: a step that needs another runs only once that one synced, and ends as it did otherwise", async () => {
    for (const [first = "synced", second = "synced"] of every(2)) {
      const ran: Array<number> = []
      const joined = onceSynced(step(first, 0, ran), step(second, 1, ran))
      const ended = await outcome(joined())
      expect(ran).toEqual(first === "synced" ? [0, 1] : [0])
      const alone =
        first === "synced" ? step(second, 1, []) : step(first, 0, [])
      expect(ended).toBe(await outcome(alone()))
    }
  })
})
