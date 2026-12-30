/**
 * Jobs › Today's address (JC4): the route keeps its words as text, so that no
 * build but the phone's carries what reads them, and must drop none of them.
 */
import { describe, expect, it } from "vitest"

import { Route } from "@/routes/_dashboard/_apk/jobs/index"
import type { Page } from "@/lib/jobs/concerns"
import { levelSearch, wayTo } from "@/lib/jobs/concerns"

describe("the address of Today's levels", () => {
  it("keeps what every row leads to", () => {
    const read = Route.options.validateSearch
    if (typeof read !== "function") throw new Error("a function")
    const pages: ReadonlyArray<Page> = [
      "concern:offer",
      "step:decide",
      "work:later",
    ]
    for (const page of pages) {
      const way = wayTo(page)
      if (!("search" in way)) throw new Error("a level")
      expect(levelSearch(read(way.search))).toEqual(way.search)
      expect(Object.keys(way.search)).toHaveLength(1)
    }
    expect(read({ concern: 1, step: null, work: {} })).toEqual({})
  })
})
