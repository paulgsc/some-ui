/**
 * The address of My data's recordings (C2779, C2790): every word a figure's
 * link says reaches the page, so it opens what was counted, and what names
 * nothing is left out.
 */
import { Route } from "@/routes/_dashboard/_apk/settings/data/$kind"
import { searchOfView } from "@some-ui/shared"
import { expect, it } from "vitest"

import { recordingsView } from "@/lib/my-data/collection"
import { viewOf } from "@/lib/phone-room/model"

const read = (search: Record<string, unknown>): unknown => {
  const { validateSearch } = Route.options
  if (typeof validateSearch !== "function") throw new Error("no validator")
  return validateSearch(search)
}

it("keeps every word What fills this phone's links say", () => {
  for (const place of [null, "phone", "going", "refused", "home"] as const) {
    const view = viewOf("lens", place)
    const { kind: _kind, ...search } = searchOfView(view)
    expect(read(search)).toEqual(search)
    expect(recordingsView("lens", { ...search })).toEqual(view)
  }
})

it("leaves out what names nothing", () => {
  expect(read({ by: "copy", week: 7, note: "", other: "x" })).toEqual({})
})
