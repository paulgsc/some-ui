/** @vitest-environment node */
/**
 * Promise HA1 (#3172): `askHeard` and `askDay` say every way home gives no
 * reading of a note as itself, and Studio's idea screen says each.
 *
 * - _Claim:_ `../heard`'s `askHeard` and `../day-heard`'s `askDay` end an
 *   unpaired phone as `unpaired`, a `200` whose body this build can't read
 *   as `unreadable`, and any other status, or no answer, as `unreachable`
 *   (`@some-ui/voice-capture`'s `NotHeard`); the idea screen
 *   (`@some-ui/soundbites`' `stepHearing`, the turn's notices) says each in
 *   its own words, for any answer that reaches it, before the deadline or
 *   after it; and Studio's spoken card says a take whose answer it can't
 *   read is on home, since a `200` means home holds it.
 * - _Family:_ the link's state (paired, unpaired, busy) × home's answer
 *   (404, a busy status, another status, no answer, a 200 read, a 200 not
 *   read) × the read (a note's words, Clock's day) × the take held by home
 *   or not × the answer before or past the idea screen's deadline.
 * - _Proof:_ the type (`NotHeard`, one union that `stepHearing`,
 *   `hearOnHome` and Clock's `day-hearing-home` switch over with
 *   `assertNever`); this file and `./day-heard.test.ts` over each status,
 *   body and link state; soundbites' `idea/__tests__/hearing.test.ts` and
 *   voice-capture's `turn.test.ts` over each notice; and
 *   `routes/__tests__/studio-spoken.test.tsx` over the spoken card saying a
 *   take home answered for in words it can't read is on home.
 * - _Tolerance:_ an answer still out when the idea screen's deadline passes
 *   is dropped, as IH1 drops late words, so the screen says the take wasn't
 *   heard in time. The other readers of these answers (the shared wait in
 *   `lib/home-hearing`, so the shop's hunch and Clock's day;
 *   `./fast-track`; Rust Rounds' week; the spoken card's heard line, which
 *   says nothing for them; its where line says an unreadable one is on
 *   home, and an unpaired one nothing) don't yet say `unpaired` and
 *   `unreadable` as themselves (#4068): the shared wait reads both as a
 *   home that can't give its reading, as it did before HA1.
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
      // A link busy with another run turns this one away.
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

const { askHeard, heardPath, readHeard } = await import("@/lib/home-link/heard")

const ok = (body: unknown): HomeAnswer => ({
  status: 200,
  body: JSON.stringify(body),
})

beforeEach(() => {
  pairedNow = true
  asked.length = 0
})

describe("home's words for a take (MIC10, GET /voice-notes/:id/heard)", () => {
  it("reads not held, held and not heard, and heard, ignoring other fields", () => {
    expect(readHeard({ status: 404, body: "" })).toEqual({ kind: "notHeld" })
    expect(readHeard(ok({ heard: null }))).toEqual({ kind: "notYet" })
    expect(
      readHeard(
        ok({
          heard: {
            text: "a short about the picks",
            heardAt: "2026-11-01T09:00:00Z",
            language: "en",
          },
          note: "t1",
        })
      )
    ).toEqual({ kind: "heard", text: "a short about the picks" })
    expect(
      readHeard(ok({ heard: { text: "", heardAt: "2026-11-01T09:00:00Z" } }))
    ).toEqual({ kind: "heard", text: "" })
  })

  // A gateway's 502 or 504 never reaches here: the link holds it as home
  // restarting (HR1, `./home-restart.test.ts` polls it through the link).
  it("reads home saying it is busy as busy", () => {
    for (const status of [429, 503]) {
      expect(readHeard({ status, body: "" })).toEqual({ kind: "busy" })
    }
  })

  it("reads another status as home not answering as it should", () => {
    for (const status of [500, 401]) {
      expect(readHeard({ status, body: "" })).toEqual({ kind: "unreachable" })
    }
  })

  it("reads a 200 this build can't read as unreadable (HA1)", () => {
    for (const odd of [
      { status: 200, body: "not json" },
      ok({}),
      ok({ heard: { text: 3, heardAt: "then" } }),
      ok({ heard: { text: "no time" } }),
    ]) {
      expect(readHeard(odd)).toEqual({ kind: "unreadable" })
    }
  })

  it("asks once, by the note's id encoded, through the link", async () => {
    answer = ok({ heard: null })
    expect(await askHeard("idea take:1")).toEqual({ kind: "notYet" })
    expect(asked).toEqual([["GET", "/voice-notes/idea%20take%3A1/heard"]])
    expect(heardPath("t1")).toBe("/voice-notes/t1/heard")
  })

  it("is busy, asking nothing, when the link is busy with another run", async () => {
    answer = null
    expect(await askHeard("t1")).toEqual({ kind: "busy" })
    expect(asked).toEqual([])
  })

  it("is unpaired, asking nothing, on a phone not paired (HA1)", async () => {
    pairedNow = false
    expect(await askHeard("t1")).toEqual({ kind: "unpaired" })
    expect(asked).toEqual([])
  })

  it("is unreachable when home doesn't answer", async () => {
    answer = new Error("no answer")
    expect(await askHeard("t1")).toEqual({ kind: "unreachable" })
  })
})
