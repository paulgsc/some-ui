/**
 * The home-owned kinds' table against home's routes (HS1, #4050), as a pure
 * function. `scripts/check-home-kinds.ts` runs it.
 */
import type { KindRow } from "@eslint/home-kinds.js"
import { findHomeKindDrift } from "@eslint/home-kinds.js"
import { describe, expect, it } from "vitest"

const SERVED = [
  "GET /clock/records",
  "PUT /clock/records/:id",
  "POST /auth/sign-out",
  "PUT /routine/reflections/:id",
]

const CLOCK: KindRow = {
  id: "clock",
  writes: ["PUT /clock/records/:id"],
  read: {
    route: "GET /clock/records",
    at: "apps/www/src/lib/clock/home-records.ts",
  },
}
const REFLECTIONS: KindRow = {
  id: "reflections",
  writes: ["PUT /routine/reflections/:id"],
  read: { route: null, at: null },
}
const NOT = { "POST /auth/sign-out": "Signing out." }

const drift = (
  over: Partial<Parameters<typeof findHomeKindDrift>[0]> = {}
): ReadonlyArray<string> =>
  findHomeKindDrift({
    kinds: [CLOCK, REFLECTIONS],
    notKinds: NOT,
    served: SERVED,
    exists: () => true,
    ...over,
  })

describe("findHomeKindDrift", () => {
  it("passes a table that claims every write route once, each read a GET home serves", () => {
    expect(drift()).toEqual([])
  })

  it("fails a write route home serves that no kind declares", () => {
    expect(drift({ served: [...SERVED, "PUT /shelf/:activity/:key"] })).toEqual(
      [
        "PUT /shelf/:activity/:key is a write home serves that no kind declares: add it to its kind in HOME_KINDS, or to NOT_KINDS with why.",
      ]
    )
  })

  it("fails a route named twice, or named and not served", () => {
    expect(
      drift({ notKinds: { ...NOT, "PUT /clock/records/:id": "No." } })
    ).toEqual([
      "PUT /clock/records/:id is named by clock and NOT_KINDS: one place only.",
    ])
    expect(
      drift({ served: SERVED.filter((r) => r !== "POST /auth/sign-out") })
    ).toEqual(["NOT_KINDS name POST /auth/sign-out, which home doesn't serve."])
  })

  it("fails a read that isn't a GET home serves, and a reader that doesn't exist", () => {
    const wrong: KindRow = {
      ...CLOCK,
      read: { route: "PUT /clock/records/:id", at: "gone.ts" },
    }
    expect(drift({ kinds: [wrong, REFLECTIONS], exists: () => false })).toEqual(
      [
        "clock reads by PUT /clock/records/:id, which is not a GET.",
        "clock is read in gone.ts, which doesn't exist.",
      ]
    )
    const unserved: KindRow = {
      ...CLOCK,
      read: { route: "GET /clock", at: null },
    }
    expect(drift({ kinds: [unserved, REFLECTIONS] })).toEqual([
      "clock reads by GET /clock, which home doesn't serve.",
    ])
  })

  it("fails a write named by a GET, and a NOT_KINDS entry without why", () => {
    const reads: KindRow = {
      ...CLOCK,
      writes: [...CLOCK.writes, "GET /clock/records"],
    }
    expect(drift({ kinds: [reads, REFLECTIONS] })).toContain(
      "clock writes by GET /clock/records, which is not a write."
    )
    expect(drift({ notKinds: { "POST /auth/sign-out": " " } })).toEqual([
      "NOT_KINDS names POST /auth/sign-out without why.",
    ])
  })
})
