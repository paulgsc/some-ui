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
    copied: "always",
  },
  keepsAll: true,
  copy: "clock",
  cachedIn: [],
  answer: null,
  unsaid: [],
  proof: null,
}
const REFLECTIONS: KindRow = {
  id: "reflections",
  shape: "log",
  writes: ["PUT /routine/reflections/:id"],
  read: { route: null, at: null, copied: "never" },
  keepsAll: false,
  copy: null,
  cachedIn: ["policy.ts"],
  answer: null,
  unsaid: [],
  proof: ["drain.test.ts"],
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
    copies: ["clock"],
    baseKeepsAll: new Set(["clock"]),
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
      read: {
        route: "PUT /clock/records/:id",
        at: "gone.ts",
        copied: "always",
      },
    }
    expect(
      drift({
        kinds: [wrong, REFLECTIONS],
        exists: (path) => path !== "gone.ts",
      })
    ).toEqual([
      "clock reads by PUT /clock/records/:id, which is not a GET.",
      "clock is read in gone.ts, which doesn't exist.",
    ])
    const unserved: KindRow = {
      ...CLOCK,
      read: { route: "GET /clock", at: null, copied: "always" },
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

  it("fails a kind newly kept whole, a new one among them, and passes one the base kept so (C2923)", () => {
    expect(drift({ baseKeepsAll: new Set() })).toEqual([
      "clock keeps every record on the phone for good, which the base branch doesn't: home is the store, and a phone keeps what it hasn't sent and a capped cache (C2923).",
    ])
    expect(drift({ baseKeepsAll: null })).toEqual([])
    expect(
      drift({ kinds: [{ ...CLOCK, keepsAll: false }, REFLECTIONS] })
    ).toEqual([
      "clock was kept whole on the phone at the base branch, and now names no test that shows a record leave once home holds it.",
    ])
    expect(
      drift({
        kinds: [
          { ...CLOCK, keepsAll: false, proof: ["clock.test.tsx"] },
          REFLECTIONS,
        ],
      })
    ).toEqual([])
  })

  it("fails a copy no kind or two kinds have, and a kind whose read and cache disagree", () => {
    expect(drift({ copies: ["clock", "shelf"] })).toEqual([
      "COPIES' shelf is the cache of no kind: one kind each.",
    ])
    expect(
      drift({ kinds: [CLOCK, { ...REFLECTIONS, copy: "clock" }] })
    ).toEqual([
      "reflections is not read back as a copy, but its cache names clock.",
      "COPIES' clock is the cache of clock and reflections: one kind each.",
    ])
    expect(
      drift({ kinds: [{ ...CLOCK, copy: null }, REFLECTIONS], copies: [] })
    ).toEqual([
      "clock is read back as a copy, but its cache names none in COPIES.",
    ])
  })

  it("lets a kind read in its lane's exchange keep a copy, or none", () => {
    const read = { ...CLOCK.read, copied: "may" as const }
    expect(drift({ kinds: [{ ...CLOCK, read }, REFLECTIONS] })).toEqual([])
    expect(
      drift({
        kinds: [{ ...CLOCK, read, copy: null }, REFLECTIONS],
        copies: [],
      })
    ).toEqual([])
  })

  it("holds an answer a kind keeps to what holds its copy", () => {
    const answer = {
      copy: "played",
      route: "GET /clock/played",
      at: "played.ts",
    }
    const kinds = [{ ...CLOCK, answer }, REFLECTIONS]
    const copies = ["clock", "played"]
    const served = [...SERVED, answer.route]
    expect(drift({ kinds, copies, served })).toEqual([])
    expect(drift({ kinds, copies })).toEqual([
      "clock reads by GET /clock/played, which home doesn't serve.",
    ])
    expect(
      drift({ kinds, copies, served, exists: (path) => path !== answer.at })
    ).toEqual(["clock is read in played.ts, which doesn't exist."])
    expect(
      drift({
        kinds: [
          { ...CLOCK, answer: { ...answer, copy: "clock" } },
          REFLECTIONS,
        ],
        copies,
        served,
      })
    ).toEqual(["COPIES' played is the cache of no kind: one kind each."])
  })

  it("fails a cache kept in a module that doesn't exist, and a kind that leaves unsaid what it must say", () => {
    expect(drift({ exists: (path) => path !== "policy.ts" })).toEqual([
      "reflections is cached in policy.ts, which doesn't exist.",
    ])
    expect(
      drift({ kinds: [{ ...CLOCK, unsaid: ["loses"] }, REFLECTIONS] })
    ).toEqual(["clock leaves its loses empty."])
  })

  it("fails a kind that says its records leave and names no test that shows it", () => {
    const proving = (proof: ReadonlyArray<string>): ReadonlyArray<string> =>
      drift({ kinds: [CLOCK, { ...REFLECTIONS, proof }] })
    expect(proving([])).toEqual([
      "reflections says the phone keeps only the unsent, and names no test that shows a record leave once home holds it.",
    ])
    expect(proving(["drain.ts"])).toEqual([
      "reflections proves by drain.ts that a record leaves once home holds it, which is no test here.",
    ])
  })
})
