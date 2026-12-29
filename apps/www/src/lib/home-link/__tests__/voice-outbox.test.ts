/**
 * What of the game bites is still only on this phone (`../voice`): a
 * bite the phone could not keep yet is counted, a bite waits until home
 * holds it, one home refused stays and is counted apart, never as gone, and
 * one home holds is counted as kept there, since the first such (#2080).
 */
import type { StoredBite } from "@some-ui/game-week"
import { describe, expect, it } from "vitest"

import { doneWaitingOf, outboxView } from "@/lib/home-link/voice"
import { INITIAL_VOICE_HOME } from "@/lib/voice-home/model"

const bite = (id: string, homeSince?: number): StoredBite => ({
  id,
  gameId: "401772981",
  at: "2026-11-01T21:00:00.000Z",
  contentType: "audio/webm",
  durationMs: 4_000,
  fields: {},
  holdUntil: 0,
  ...(homeSince === undefined ? {} : { homeSince }),
})

const NONE: ReadonlySet<string> = new Set()

describe("outboxView", () => {
  it("never counts a bite that left on a home's word as waiting, nor as on this home but by its own word (HP1)", () => {
    expect(
      outboxView(
        { notKept: 0, saved: 0 },
        { bites: 0, whole: 0 },
        [bite("b1", 300)],
        INITIAL_VOICE_HOME,
        NONE,
        NONE,
        true
      )
    ).toMatchObject({ waiting: 0, onHome: null })
  })

  it("says since when by the home paired with now, and counts one another home held, still here, as waiting for it (HP1)", () => {
    expect(
      outboxView(
        { notKept: 0, saved: 0 },
        { bites: 0, whole: 0 },
        [bite("b1", 300), bite("b2", 200), bite("b3", 100)],
        {
          ...INITIAL_VOICE_HOME,
          held: ["b1"],
          heldAt: { b1: new Date(900).toISOString() },
        },
        NONE,
        new Set(["b2"]),
        true
      )
    ).toMatchObject({ waiting: 1, onHome: { count: 1, since: 900 } })
  })

  it("counts each bite not kept yet, each home doesn't hold as waiting, and each it refused apart", () => {
    const home = {
      ...INITIAL_VOICE_HOME,
      held: ["b1", "n9"],
      refused: [
        { id: "b3", why: "home holds another recording under its name" },
      ],
    }
    expect(
      outboxView(
        { notKept: 1, saved: 2 },
        { bites: 2, whole: 1 },
        [bite("b1", 300), bite("b2"), bite("b3"), bite("b4")],
        home,
        NONE,
        NONE,
        true
      )
    ).toEqual({
      notKept: 1,
      saved: 2,
      unread: { bites: 2, whole: 1 },
      waiting: 2,
      refused: 1,
      sending: true,
      onHome: { count: 1, since: 300 },
    })
    expect(
      outboxView(
        { notKept: 0, saved: 0 },
        { bites: 0, whole: 0 },
        [],
        INITIAL_VOICE_HOME,
        NONE,
        NONE,
        false
      )
    ).toEqual({
      notKept: 0,
      saved: 0,
      unread: { bites: 0, whole: 0 },
      waiting: 0,
      refused: 0,
      sending: false,
      onHome: null,
    })
  })
})

describe("the game bites that wait for home no more (GWR1, #2264)", () => {
  it("names those home holds, a refusal not tried again and a recording gone, never one tried again, and keeps the set while nothing moved", () => {
    const home = {
      held: ["h1"],
      refused: [
        { id: "r1", why: "x", because: "fields" as const },
        {
          id: "r2",
          why: "x",
          because: "fields" as const,
          retrying: true as const,
        },
      ],
    }
    const gone: ReadonlySet<string> = new Set(["g1"])
    const ids = doneWaitingOf(home, gone)
    expect([...ids].sort()).toEqual(["g1", "h1", "r1"])
    expect(doneWaitingOf(home, gone)).toBe(ids)
    expect(doneWaitingOf({ ...home, held: [...home.held] }, gone)).not.toBe(ids)
  })

  it("counts in the outbox the same bites as waiting that the limit counts: a refusal tried again among them, a recording gone not", () => {
    const view = outboxView(
      { notKept: 0, saved: 0 },
      { bites: 0, whole: 0 },
      [bite("w"), bite("h"), bite("r"), bite("t"), bite("g")],
      {
        ...INITIAL_VOICE_HOME,
        held: ["h"],
        refused: [
          { id: "r", why: "x", because: "fields" },
          { id: "t", why: "x", because: "fields", retrying: true },
        ],
      },
      new Set(["g"]),
      NONE,
      true
    )
    expect(view).toMatchObject({ waiting: 2, refused: 1 })
  })
})
