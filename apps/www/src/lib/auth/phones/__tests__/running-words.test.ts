/** What the lan web says of how a phone is running (#4345), in the person's terms. */
import { describe, expect, it } from "vitest"

import { phonesFrom } from "@/lib/auth/phones/home"
import type { RunningSeen } from "@/lib/auth/phones/running-words"
import { besideOf, RUNNING } from "@/lib/auth/phones/running-words"
import { MACHINERY } from "@/lib/home-link/__tests__/machinery"
import { HOME_KINDS } from "@/lib/home-link/kinds"
import { VOICE_OFS } from "@/lib/voice-home/model"

const SEEN: RunningSeen = {
  build: "a".repeat(40),
  builtAt: "2026-12-24T12:00:00Z",
  waiting: {},
  refused: {},
  uncounted: [],
  room: { usedPercent: 40, notKept: [] },
  off: [],
  failures: {},
  changedOn: "2026-12-24",
}

const KINDS: ReadonlyArray<string> = [
  ...Object.keys(HOME_KINDS).filter((kind) => kind !== "voiceNotes"),
  ...VOICE_OFS.map((of) => `voiceNotes:${of}`),
  "hunches",
  "aKindOfANewerApp",
]

const each = <T>(names: ReadonlyArray<string>, to: T): Record<string, T> =>
  Object.fromEntries(names.map((name) => [name, to]))

describe("what is said of a phone", () => {
  it("names no machinery nor any kind's own name, whatever a phone tells", () => {
    for (const count of [1, 2]) {
      for (const usedPercent of [null, 90, 120]) {
        const seen: RunningSeen = {
          ...SEEN,
          waiting: each(KINDS, count),
          refused: each(KINDS, count),
          uncounted: KINDS,
          room: { usedPercent, notKept: ["usage"] },
          off: ["microphone", "notifications", "nearby", "usage", "newer"],
          failures: { unreachable: 9, unknown: count },
          leftOut: count,
        }
        for (const line of [
          ...RUNNING.lines(seen),
          RUNNING.version(seen, "different"),
          RUNNING.untold,
        ]) {
          expect(line).not.toMatch(MACHINERY)
          expect(line).not.toMatch(
            /voiceNotes|Sends|appEvents|unreachable|\bnewer(?! than home)/
          )
        }
      }
    }
  })

  it("says what waits and what home didn't take, the most first", () => {
    expect(
      RUNNING.lines({
        ...SEEN,
        waiting: { practiceSessions: 1, "voiceNotes:game": 78 },
        refused: { "voiceNotes:studio": 2 },
      })
    ).toEqual([
      "Waiting to come home: 78 game bites and 1 finished session.",
      "Home didn't take 2 Studio recordings. Still on the phone.",
      "This is what it last told home, which last changed Dec 24.",
    ])
  })

  it("never says nothing waits where the phone couldn't count", () => {
    expect(RUNNING.lines(SEEN)[0]).toBe("Nothing waits to come home.")
    expect(
      RUNNING.lines({
        ...SEEN,
        uncounted: ["aph", "studioVideos", "voiceNotes:studio", "shelf"],
      }).slice(0, 2)
    ).toEqual([
      "Nothing it could count waits to come home.",
      "Not counted yet: aph, Studio, and shelf items.",
    ])
  })

  it("says what is off, full or gone wrong only when it is", () => {
    const quiet = RUNNING.lines(SEEN)
    expect(quiet).toHaveLength(2)
    expect(
      RUNNING.lines({
        ...SEEN,
        room: { usedPercent: 90, notKept: ["choice"] },
        off: ["microphone"],
        failures: { unreachable: 40, unknown: 1 },
        leftOut: 1,
      }).slice(1, -1)
    ).toEqual([
      "About 90% of the app's room is used.",
      "It couldn't keep something since the app was opened.",
      "Turned off: Microphone.",
      "1 thing has gone wrong in the app since it began counting.",
      "It told home 1 more thing home can't read yet: its app is newer than home.",
    ])
  })
})

describe("one phone's version beside another's", () => {
  const other = { ...SEEN, build: "b".repeat(40) }
  it("is older only when another's was made later", () => {
    const newer = { ...other, builtAt: "2026-12-24T12:00:01Z" }
    expect(besideOf(SEEN, [newer])).toBe("older")
    expect(besideOf(newer, [SEEN])).toBeNull()
    expect(besideOf(SEEN, [SEEN])).toBeNull()
    expect(besideOf(SEEN, [])).toBeNull()
  })

  it("is only different where no time can order them, and nothing where one doesn't know its own", () => {
    expect(besideOf(SEEN, [{ ...other, builtAt: null }])).toBe("different")
    expect(besideOf({ ...SEEN, builtAt: null }, [other])).toBe("different")
    expect(besideOf(SEEN, [{ ...other, build: null }])).toBeNull()
    expect(RUNNING.version({ ...SEEN, build: null }, null)).toMatch(/doesn't/)
  })
})

describe("home's list with reports", () => {
  const phone = { phoneId: "a", pairedOn: null, label: null, renewedAt: 1 }
  const of = (running: unknown): RunningSeen | null | undefined =>
    phonesFrom({ phones: [{ ...phone, running }] })[0]?.running

  it("reads a report, and lists a phone all the same without one it can read", () => {
    expect(of({ ...SEEN, leftOut: 2 })).toEqual({ ...SEEN, leftOut: 2 })
    expect(phonesFrom({ phones: [phone] })[0]?.running).toBeNull()
    expect(of({ build: 4 })).toBeNull()
  })
})
