/**
 * The videos made in sittings (`/journal/episodes/making`) open on the
 * video `?project` names, and to record its `&scene` (#3402), as Your ideas
 * links the one an idea became (ST19); anything else is dropped, and they
 * open on the one touched last.
 */

import { Route } from "@/routes/_dashboard/_apk/journal/episodes/making"
import { describe, expect, it } from "vitest"

const read = (search: Record<string, unknown>): unknown => {
  const validate = Route.options.validateSearch
  if (typeof validate !== "function") throw new Error("no validateSearch")
  return validate(search)
}

describe("/journal/episodes/making's search", () => {
  it("takes the video to open on", () => {
    expect(read({ project: "week-8-picks-20261030" })).toEqual({
      project: "week-8-picks-20261030",
    })
  })

  it("takes the scene of it to record (#3402)", () => {
    expect(read({ project: "week-8", scene: "path" })).toEqual({
      project: "week-8",
      scene: "path",
    })
    expect(read({ project: "week-8", scene: "" })).toEqual({
      project: "week-8",
    })
    expect(read({ scene: "path" })).toEqual({})
  })

  it("drops anything else", () => {
    expect(read({ project: "" })).toEqual({})
    expect(read({ project: 8 })).toEqual({})
    expect(read({})).toEqual({})
  })
})
