import { memoryProjectStore } from "@soundbites/lib/project/memory-store"
import { frictionOf, leftOnHome } from "@soundbites/lib/project/store"
import { describe, expect, it } from "vitest"

const ROW = {
  project: "p1",
  sitting: "s1",
  at: "2026-10-29T08:00:00.000Z",
  went: "snags",
  gotInTheWay: "the mic clipped",
  shot: "s3",
}

describe("a friction row as read back", () => {
  it("keeps every field report wrote", () => {
    expect(frictionOf(ROW)).toEqual(ROW)
  })

  it("reads a row from before reports named their scene, naming none", () => {
    const { shot: _, ...older } = ROW
    expect(frictionOf(older)).toEqual({ ...ROW, shot: null })
  })

  it("is null for a row that is not a report", () => {
    expect(frictionOf({ ...ROW, went: "fine" })).toBeNull()
    expect(frictionOf(null)).toBeNull()
  })
})

describe("SFL1: what is left of an answer once home holds it", () => {
  const kept = { id: "p1:s1", ...ROW }

  it("is its key alone, which reads as no answer and takes the place of a second", () => {
    const mark = leftOnHome(kept, { ...ROW, went: "snags" })
    expect(mark).toEqual({ id: kept.id, onHome: true })
    expect(frictionOf(mark)).toBeNull()
  })

  it("is the row itself when it isn't that very answer, or has left already", () => {
    expect(leftOnHome(kept, { ...ROW, went: "rough" })).toBeNull()
    expect(leftOnHome(kept, { ...ROW, went: "snags", shot: null })).toBeNull()
    expect(
      leftOnHome({ id: kept.id, onHome: true }, { ...ROW, went: "snags" })
    ).toBeNull()
    expect(leftOnHome(undefined, { ...ROW, went: "snags" })).toBeNull()
  })

  it("refuses a second answer for the sitting in Studio's own tests' store as well", async () => {
    const { store } = memoryProjectStore()
    const answer = { ...ROW, went: "snags" as const }
    await store.report(answer)
    await store.letGoFriction([{ ...answer, went: "rough" }])
    expect(await store.friction()).toEqual([answer])
    await store.letGoFriction([answer])
    expect(await store.friction()).toEqual([])
    await expect(store.report(answer)).rejects.toThrow()
  })
})
