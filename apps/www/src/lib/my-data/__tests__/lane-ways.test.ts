/**
 * Where each kind of a record sent home leads (EDGES, #4171; C2791): to the
 * page My data gives the same records, or nowhere with why, and never to a
 * list of what home keeps from a count of none there.
 */
import { describe, expect, it } from "vitest"

import type { LaneRow } from "@/lib/home-link/words"
import { WORDS } from "@/lib/home-link/words"
import { KEPT_WAYS } from "@/lib/my-data/kept-ways"
import { LANE_WAYS, laneFigure } from "@/lib/my-data/lane-ways"
import { KEPT_WAY_WORDS } from "@/lib/my-data/words"

const row = (over: Partial<LaneRow>): LaneRow => ({
  kind: "sessions",
  label: "Finished sessions",
  value: "3 on home",
  on: "home",
  refused: 0,
  more: [],
  ...over,
})

describe("laneFigure", () => {
  it("opens what it counts, saying what opens there after what it says", () => {
    expect(laneFigure(row({ more: ["Home didn't take 2."] }))).toEqual({
      value: "3 on home",
      label: "Finished sessions",
      line: `Home didn't take 2. ${KEPT_WAY_WORDS.onThisPhone}`,
      opens: { kind: "open", page: "sessions" },
    })
  })

  it("opens nothing for none on home, or a page of home's for what is only here", () => {
    const plain = { kind: "none", why: null }
    expect(laneFigure(row({ on: "none" })).opens).toEqual(plain)
    expect(laneFigure(row({ kind: "voice", on: "phone" })).opens).toEqual(plain)
    expect(laneFigure(row({ kind: "ideas", on: "phone" })).opens).toEqual(plain)
    // Those home didn't take are here: on this phone's page, not home's.
    const refused = { on: "none", refused: 2 } as const
    expect(laneFigure(row({ kind: "episodeNotes", ...refused })).opens).toEqual(
      { kind: "open", page: "episodeNotes" }
    )
    for (const on of ["none", "phone"] as const)
      expect(laneFigure(row({ kind: "ideas", refused: 2, on })).opens).toEqual({
        kind: "none",
        why: KEPT_WAY_WORDS.notTaken,
      })
    // This phone's own page has them, paired or not, or not known yet.
    expect(laneFigure(row({ on: "phone" })).opens.kind).toBe("open")
    expect(laneFigure(row({ on: "unread" })).opens.kind).toBe("open")
    expect(laneFigure(row({ kind: "voice", on: "unread" })).opens).toEqual(
      plain
    )
  })

  it("says why where no page lists them, whatever home holds", () => {
    expect(laneFigure(row({ kind: "rustPastes", on: "phone" }))).toEqual({
      value: "3 on home",
      label: "Finished sessions",
      opens: { kind: "none", why: KEPT_WAY_WORDS.noPage },
    })
  })
})

it("says why of every kind with no way but Clock's", () => {
  const kinds = Object.values(WORDS).flatMap(({ rows }) =>
    rows.map(({ kind }) => kind)
  )
  expect(new Set(kinds)).toEqual(new Set(Object.keys(LANE_WAYS)))
  const silent = kinds.filter((kind) => {
    const way = LANE_WAYS[kind]
    return way.kind === "none" && way.why === null
  })
  expect(silent).toEqual(["clock"])
  expect(LANE_WAYS.sessions).toBe(KEPT_WAYS.sessions)
})
