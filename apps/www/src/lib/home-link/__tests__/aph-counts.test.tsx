/**
 * @vitest-environment jsdom
 *
 * **WOR1: a change to aph, or a recording, is told as waiting or as refused,
 * never both, and no lane is all clear over either.**
 *
 * - _Claim:_ a change to aph's record, or a recording, kept on this phone is
 *   counted once, as waiting to go home or as one home didn't take; aph's mark
 *   and the phone's report to home give the same numbers; and a lane's mark
 *   says up to date only when it counts neither.
 * - _Family:_ where aph's record is kept (this phone, home) × what of it is
 *   there (nothing, only waiting, only refused, both) × who reads it (the
 *   mark, the report); a recording refused, then tried again; every lane ×
 *   waiting or not × refused or not.
 * - _Proof:_ this file, each pair of up to two waiting and two refused, over
 *   a store that counts as aph's does (`AphWhere`'s `unsent`, which
 *   packages/ui/aph `lib/__tests__/sync.test.ts` holds); `voice-send.test.ts`
 *   (VO3) for a recording; `words.test.ts` for the all clear.
 * - _Tolerance:_ the report says aph is uncounted until its screens have
 *   opened in this launch. A draft counts as waiting while the record is on
 *   this phone alone, and as neither once it is on home, where it goes only
 *   when submitted. A recording tried again whose store doesn't list it is
 *   neither till the next copy pass. The report leaves out one whose copy
 *   for home is gone, which the lane counts as refused. A video, a work time and a shop hunch
 *   home didn't take are said once and counted by no lane (#4379).
 *   A change that clashes with home's record is also in the note of what
 *   isn't shown, which says neither waiting nor refused.
 */
import type { AphStore, AphWhere } from "@some-ui/aph"
import { cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import type * as AphModule from "@/lib/home-link/aph"

vi.mock("@/lib/device-backend/native-http", () => ({
  homeRequest: (): never => {
    throw new Error("a count asks home nothing")
  },
}))

let aph: typeof AphModule
beforeEach(async () => {
  vi.resetModules()
  aph = await import("@/lib/home-link/aph")
})
afterEach(cleanup)

type Told = { readonly waiting: number; readonly refused: number | undefined }

/** aph's store of `length` entries, kept as `where` says, for a reader alone. */
function storeOf(where: AphWhere, length: number): AphStore {
  const state: ReturnType<AphStore["get"]> = {
    settings: {
      checkpoints: [],
      labels: [],
      step: 1,
      usualLow: 0,
      usualHigh: 1,
      tolerance: 1,
      since: "2026-11-01",
    },
    entries: [],
  }
  const unused = (): never => {
    throw new Error("a count changes nothing")
  }
  Object.defineProperty(state.entries, "length", { value: length })
  return {
    get: () => state,
    where: () => where,
    subscribe: () => () => undefined,
    keepOnHome: unused,
    outbox: unused,
    sent: unused,
    pulled: unused,
    exchanges: unused,
    save: unused,
    review: unused,
    editEntry: unused,
    rewriteMine: unused,
    remove: unused,
    submit: unused,
    deleteDraft: unused,
    editSettings: unused,
  }
}

/** What the lane's mark and the phone's report each say of `store`. */
function told(store: AphStore): {
  readonly mark: Told
  readonly report: Told | null
} {
  const lane = aph.aphLane({
    store,
    exchange: () => Promise.resolve({ kind: "synced" }),
    read: () => Promise.resolve({ kind: "synced" }),
  })
  const { result } = renderHook(() => lane.useCounts())
  const { waiting, refused } = result.current
  return { mark: { waiting, refused: refused.aph }, report: aph.aphOnPhone() }
}

const upToTwo = [0, 1, 2]
it.each(
  upToTwo.flatMap((waiting) => upToTwo.map((refused) => ({ waiting, refused })))
)(
  "tells $waiting waiting and $refused refused as that, on the mark and in the report",
  ({ waiting, refused }) => {
    const store = storeOf(
      {
        kind: "home",
        pulled: true,
        unsent: waiting + refused,
        refused: Array.from({ length: refused }, (_, i) => ({
          id: String(i),
          why: "no",
        })),
        hidden: 0,
        edits: 0,
      },
      9
    )
    expect(told(store)).toEqual({
      mark: { waiting, refused },
      report: { waiting, refused },
    })
  }
)

it("tells every entry as waiting while the record is on this phone alone", () => {
  expect(told(storeOf({ kind: "device" }, 3))).toEqual({
    mark: { waiting: 3, refused: 0 },
    report: { waiting: 3, refused: 0 },
  })
})

it("tells the report nothing till aph's screens have opened", () => {
  expect(aph.aphOnPhone()).toBeNull()
})
