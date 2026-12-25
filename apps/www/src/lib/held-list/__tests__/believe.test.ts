/**
 * KS1: what a start believes of a take, over every copy of it.
 */
import { describe, expect, it } from "vitest"

import { onItem } from "@/lib/held-list"
import { believe } from "@/lib/held-list/believe"

import type { Item } from "./leaving-store"

const STANDINGS = [undefined, "earlier", "set-aside"] as const
const at = (n: number): Item => {
  const standing = STANDINGS[n]
  return { id: "a", at: 1, ...(standing === undefined ? {} : { standing }) }
}

describe("believe (KS1)", () => {
  it.each([
    ["row", { rows: new Map([["a", at(1)]]), marks: [], beside: [] }],
    [
      "mark",
      {
        rows: new Map<string, Item>(),
        marks: [{ item: at(1), supersedes: null }],
        beside: [],
      },
    ],
    [
      "entry",
      {
        rows: new Map<string, Item>(),
        marks: [],
        beside: [{ item: at(1), supersedes: null }],
      },
    ],
  ])(
    "takes what a list moved aside says for older than the %s, whichever says more (#4416)",
    (_, later) => {
      const old = { ...at(0), at: 9 }
      const found = believe(
        {
          ...later,
          aside: [{ item: old, supersedes: null, aside: true }],
        },
        onItem<Item>()
      ).get("a")
      expect(found?.item).toEqual(at(1))
    }
  )

  const copies = [0, 1, 2]
  it.each(
    copies.flatMap((row) =>
      copies.flatMap((mark) => copies.map((beside) => [row, mark, beside]))
    )
  )(
    "takes the furthest standing any copy says (row %i, mark %i, entry %i), and says whether the list lacks it",
    (row = 0, mark = 0, beside = 0) => {
      const found = believe(
        {
          rows: new Map([["a", at(row)]]),
          marks: [{ item: at(mark), supersedes: "z" }],
          aside: [],
          beside: [{ item: at(beside), supersedes: null }],
        },
        onItem<Item>()
      ).get("a")
      const furthest = Math.max(row, mark, beside)
      expect(found?.item.standing).toBe(STANDINGS[furthest])
      expect(found?.isBehind).toBe(furthest > row)
      expect(found?.supersedes).toBe("z")
    }
  )
})
