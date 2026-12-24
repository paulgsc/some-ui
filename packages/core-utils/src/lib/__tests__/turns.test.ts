import { describe, expect, it } from "vitest"

import { createTurns, turnsByOwner } from "@core-utils/lib/turns"

/** Every subset of `ids`. */
const subsets = (ids: ReadonlyArray<string>): Array<ReadonlyArray<string>> =>
  ids.reduce<Array<ReadonlyArray<string>>>(
    (all, id) => [...all, ...all.map((some) => [...some, id])],
    [[]]
  )

describe("createTurns", () => {
  it("TRN1: has everything that can be had, whichever can't, and asks for each of those again", () => {
    const ids = ["a", "b", "c", "d", "e", "f"]
    for (const most of [2, 3, 4])
      for (const again of [1, most])
        for (const never of subsets(ids)) {
          const turns = createTurns(most, again)
          const had = new Set<string>()
          const asked: Array<string> = []
          const left = (): Array<string> => ids.filter((id) => !had.has(id))
          // As long as one new one is had a read, and then once round the rest.
          for (let read = 0; read < ids.length * 2; read += 1) {
            const now = turns.next(left())
            const at = `${most} ${again} ${never.join("")} ${read}`
            expect(now.length, at).toBeLessThanOrEqual(most)
            expect(new Set(now).size, at).toBe(now.length)
            if (left().length > 0) expect(now.length, at).toBeGreaterThan(0)
            for (const id of now) {
              asked.push(id)
              turns.asked(id)
              if (never.includes(id)) continue
              had.add(id)
              turns.had(id)
            }
          }
          const at = `${most} ${again} ${never.join("")}`
          expect(left(), at).toEqual(never)
          for (const id of never)
            expect(
              asked.filter((each) => each === id).length,
              at
            ).toBeGreaterThan(1)
        }
  })

  it("asks for the new ones first, in order, and keeps one place for the one asked longest ago", () => {
    const turns = createTurns(3)
    for (const id of ["a", "b", "c"]) turns.asked(id)
    expect(turns.next(["a", "b", "c", "d", "e", "f"])).toEqual(["d", "e", "a"])
    expect(turns.next(["a", "b", "c", "d"])).toEqual(["d", "a", "b"])
    expect(turns.next(["a", "b", "c"])).toEqual(["a", "b", "c"])
  })

  it("forgets one no longer wanted, so it is new when it is wanted again", () => {
    const turns = createTurns(1)
    turns.asked("a")
    expect(turns.next(["b"])).toEqual(["b"])
    expect(turns.next(["a", "b"])).toEqual(["a"])
  })

  it("keeps each owner's turns apart, for as long as the owner is there", () => {
    const of = turnsByOwner(1)
    const [one, other] = [{}, {}]
    of(one).asked("a")
    expect(of(one)).toBe(of(one))
    expect(of(other).next(["a", "b"])).toEqual(["a"])
  })
})
