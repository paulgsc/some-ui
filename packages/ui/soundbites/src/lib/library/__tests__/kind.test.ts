/** @vitest-environment node */
import { openingView, shownOf } from "@some-ui/shared"
import type { TakeStatus } from "@soundbites/lib/library/compartments"
import { HOME_TAKE_KIND, statusOf } from "@soundbites/lib/library/kind"
import type { LibraryTake } from "@soundbites/lib/library/model"
import { describe, expect, it } from "vitest"

const heard = (text: string): LibraryTake["heard"] => ({
  text,
  language: "en",
  model: "small",
  heardAt: "2026-11-30T09:00:00.000Z",
})

const take = (
  id: string,
  day: number,
  more: Partial<LibraryTake> = {}
): LibraryTake => ({
  id,
  ref: "take:x",
  recordedAt: `2026-11-${String(day).padStart(2, "0")}T09:00:00.000Z`,
  storedAt: "2026-11-30T09:00:00.000Z",
  size: 1000,
  setAsideAt: null,
  heard: heard("words"),
  ...more,
})

describe("a take of home's, as a kind (C2653)", () => {
  const takes = [
    take("heard", 4),
    take("waiting", 1, { heard: null }),
    take("silent", 3, { heard: heard("  ") }),
    take("aside", 2, { setAsideAt: "2026-11-05T09:00:00.000Z" }),
    take("let-go", 6, { status: "recording-let-go" }),
    take("deleted", 5, { status: "deleted" }),
  ]

  it("says how each stands, a let go or a delete before anything heard", () => {
    expect(takes.map(statusOf)).toEqual(takes.map(({ id }) => id))
  })

  it("orders by when each was said, and keeps those of one standing", () => {
    const view = openingView(HOME_TAKE_KIND)
    const ids = (
      order: "newest" | "oldest",
      filter: TakeStatus | null
    ): ReadonlyArray<string> =>
      shownOf(HOME_TAKE_KIND, takes, { order, filter }, new Set()).rows.map(
        (row) => row.id
      )
    expect(view).toEqual({ order: "newest", filter: null })
    expect(ids("newest", null)).toEqual([
      "let-go",
      "deleted",
      "heard",
      "silent",
      "aside",
      "waiting",
    ])
    expect(ids("oldest", null)[0]).toBe("waiting")
    expect(ids("newest", "aside")).toEqual(["aside"])
  })

  it("offers nothing to do to many at once, and never a delete", () => {
    expect(Object.keys(HOME_TAKE_KIND.acts)).toEqual([])
    expect(HOME_TAKE_KIND.deletes).toBeUndefined()
  })
})
