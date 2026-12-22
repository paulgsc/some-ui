import { describe, expect, it } from "vitest"

import { readSeeds } from "../seeds"

describe("readSeeds", () => {
  const names = ["CONTRACT_A", "CONTRACT_B"] as const

  it("hands back every value when each is set", () => {
    expect(readSeeds(names, { CONTRACT_A: "a", CONTRACT_B: "b" })).toEqual({
      values: { CONTRACT_A: "a", CONTRACT_B: "b" },
    })
  })

  it("skips, naming each variable, when none is set, an empty one included", () => {
    const seeded = readSeeds(names, { CONTRACT_A: "" })
    expect(seeded.skip).toMatch(/\$CONTRACT_A, \$CONTRACT_B/)
  })

  it("throws when only some are set, naming what is missing", () => {
    expect(() => readSeeds(names, { CONTRACT_B: "b" })).toThrow(
      /lacks \$CONTRACT_A$/
    )
  })
})
