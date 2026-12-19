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
  "DELETE /clock/records/:id",
]

const CLOCK: KindRow = {
  id: "clock",
  shape: "log",
  writes: ["PUT /clock/records/:id"],
  read: {
    route: "GET /clock/records",
    at: "apps/www/src/lib/clock/home-records.ts",
  },
}
const REFLECTIONS: KindRow = {
  id: "reflections",
  shape: "log",
  writes: ["PUT /routine/reflections/:id"],
  read: { route: null, at: null },
}
const NOT = {
  "POST /auth/sign-out": "Signing out.",
  "DELETE /clock/records/:id": "Not a phone's.",
}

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

  it("fails a log that deletes, and passes a doc that does (C2532)", () => {
    const deletes = (shape: "log" | "doc"): KindRow => ({
      ...CLOCK,
      shape,
      writes: [...CLOCK.writes, "DELETE /clock/records/:id"],
    })
    const notKinds = { "POST /auth/sign-out": "Signing out." }
    expect(drift({ kinds: [deletes("log"), REFLECTIONS], notKinds })).toEqual([
      "clock is a log, which is never deleted from, but deletes by DELETE /clock/records/:id: make it a doc, whose state is home's answer (C2532).",
    ])
    expect(drift({ kinds: [deletes("doc"), REFLECTIONS], notKinds })).toEqual(
      []
    )
  })

  it("fails a write named by a GET, and a NOT_KINDS entry without why", () => {
    const reads: KindRow = {
      ...CLOCK,
      writes: [...CLOCK.writes, "GET /clock/records"],
    }
    expect(drift({ kinds: [reads, REFLECTIONS] })).toContain(
      "clock writes by GET /clock/records, which is not a write."
    )
    expect(
      drift({
        notKinds: { ...NOT, "POST /auth/sign-out": " " },
      })
    ).toEqual(["NOT_KINDS names POST /auth/sign-out without why."])
  })
})
