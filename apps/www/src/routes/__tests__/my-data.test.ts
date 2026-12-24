/**
 * The address of My data's recordings (C2779, C2790): every word a figure's
 * link says reaches the page, so it opens what was counted, and what names
 * nothing is left out.
 */
import { Route } from "@/routes/_dashboard/_apk/settings/data/$kind"
import { searchOfView } from "@some-ui/shared"
import { expect, it } from "vitest"

import { recordingsView } from "@/lib/my-data/collection"
import { PLACES_HERE, viewOf } from "@/lib/phone-room/model"

const read = (search: Record<string, unknown>): unknown => {
  const { validateSearch } = Route.options
  if (typeof validateSearch !== "function") throw new Error("no validator")
  return validateSearch(search)
}

it("keeps every word What fills this phone's links say", () => {
  for (const place of [null, ...PLACES_HERE]) {
    const view = viewOf("lens", place)
    const { kind: _kind, ...search } = searchOfView(view)
    expect(read(search)).toEqual(search)
    expect(recordingsView("lens", { ...search })).toEqual(view)
  }
})

it("opens what home didn't take, as the notice over any screen says it (C2915)", () => {
  const view = { filter: "refused" } as const
  expect(read(searchOfView(view))).toEqual({ show: "refused" })
  expect(recordingsView(null, { show: "refused" }).filter).toBe("refused")
})

it("leaves out what names nothing", () => {
  expect(read({ by: "copy", week: 7, note: "", other: "x" })).toEqual({})
})
