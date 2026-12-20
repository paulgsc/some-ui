/** @vitest-environment node */
/**
 * Home's reading of a day said for Clock (CLK9; paulgsc/server
 * `GET /voice-notes/:id/day`): each state of its answer, read as the phone
 * holds it, from the bodies home's own test sends.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

let pairedNow = true
let answer: HomeAnswer | Error | null = { status: 404, body: "" }
const asked: Array<[string, string]> = []

vi.mock("@/lib/home-link", () => ({
  homeLink: (): unknown => ({
    keep: async (
      run: (send: HomeCall) => Promise<unknown>
    ): Promise<
      { kind: "done"; value: unknown } | { kind: "refused"; why: string }
    > => {
      if (!pairedNow) return { kind: "refused", why: "unpaired" }
      if (answer === null) return { kind: "refused", why: "busy" }
      const reply = answer
      const value = await run((method, path) => {
        asked.push([method, path])
        return reply instanceof Error
          ? Promise.reject(reply)
          : Promise.resolve(reply)
      })
      return { kind: "done", value }
    },
  }),
}))

const { askDay, dayPath, readDay } = await import("@/lib/home-link/day-heard")

beforeEach(() => {
  pairedNow = true
  answer = { status: 404, body: "" }
  asked.length = 0
})

const ok = (body: unknown): HomeAnswer => ({
  status: 200,
  body: JSON.stringify(body),
})

describe("CLK9: the read of a day said", () => {
  it("names the note and, for a day said on that day, the minute it was said", () => {
    expect(dayPath("a b", 1290)).toBe("/voice-notes/a%20b/day?now=1290")
    expect(dayPath("d1", null)).toBe("/voice-notes/d1/day")
  })

  it("reads home's rows and what went unread", () => {
    const rows = [
      {
        id: "1",
        words: "Slept till half six",
        row: "span",
        kind: "sleep",
        until: 390,
      },
      {
        id: "2",
        words: "Work ran eight to four thirty",
        row: "shift",
        from: 480,
        until: 990,
      },
      {
        id: "3",
        words: "did twenty minutes of TOPIK",
        row: "practice",
        activity: "TOPIK",
        minutes: 20,
      },
      {
        id: "4",
        words: "I'm driving now",
        row: "check-in",
        kind: "drive",
        from: 1290,
      },
    ]
    expect(
      readDay(
        ok({ state: "heard", rows, unread: ["napped from two to three"] })
      )
    ).toEqual({
      kind: "heard",
      rows,
      unread: ["napped from two to three"],
    })
  })

  it("reads waiting as not heard yet, unheard as unheard, and a 404 as not held", () => {
    expect(readDay(ok({ state: "waiting" }))).toEqual({ kind: "notYet" })
    expect(
      readDay(ok({ state: "unheard", verdict: "nothing_said", reasons: [] }))
    ).toEqual({
      kind: "unheard",
    })
    expect(readDay({ status: 404, body: "" })).toEqual({ kind: "notHeld" })
  })

  it("reads busy as busy, another status as unreachable, and a body it can't read as unreadable (HA1)", () => {
    expect(readDay({ status: 503, body: "" })).toEqual({ kind: "busy" })
    expect(readDay({ status: 500, body: "" })).toEqual({ kind: "unreachable" })
    expect(readDay({ status: 200, body: "not json" })).toEqual({
      kind: "unreadable",
    })
  })

  it("a row of a kind or shape this build doesn't know is unreadable, never half read", () => {
    const row = (extra: object): unknown => ({
      state: "heard",
      rows: [{ id: "1", words: "w", ...extra }],
      unread: [],
    })
    expect(
      readDay(ok(row({ row: "span", kind: "appointment", until: 600 })))
    ).toEqual({
      kind: "unreadable",
    })
    expect(readDay(ok(row({ row: "nap", from: 600 })))).toEqual({
      kind: "unreadable",
    })
  })

  it("asks once, through the link, and reads its answer", async () => {
    answer = ok({ state: "waiting" })
    expect(await askDay("d 1", 1290)).toEqual({ kind: "notYet" })
    expect(asked).toEqual([["GET", "/voice-notes/d%201/day?now=1290"]])
  })

  it("is busy, asking nothing, when the link is busy; unpaired when unpaired (HA1); unreachable when unanswered", async () => {
    answer = null
    expect(await askDay("d1", null)).toEqual({ kind: "busy" })
    pairedNow = false
    expect(await askDay("d1", null)).toEqual({ kind: "unpaired" })
    expect(asked).toEqual([])
    pairedNow = true
    answer = new Error("no answer")
    expect(await askDay("d1", null)).toEqual({ kind: "unreachable" })
  })
})
