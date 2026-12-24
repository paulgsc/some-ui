/**
 * @vitest-environment jsdom
 *
 * **WOR1: what waits for home and what home didn't take are told apart, each
 * once, and no lane is all clear over either.**
 *
 * - _Claim:_ a change to aph's record, a recording, a Studio video, a work
 *   span, a shop's hunch or a file of the Jobs record, kept on this phone and
 *   not on home, is counted once, as waiting to go home or as one home didn't take; aph's mark and the
 *   phone's report to home give the same numbers; and a lane's mark says up to
 *   date only when it counts neither.
 * - _Family:_ where aph's record is kept (this phone, home) × what of it is
 *   there (nothing, only waiting, only refused, both) × who reads it (the
 *   mark, the report); a recording refused, then tried again; a video, a
 *   span, a hunch and a Jobs file refused, and going again under another version of home;
 *   a video refused, or whose takes home deleted for good, replaced by a later
 *   version or not; every lane × waiting or not × refused or not.
 * - _Proof:_ this file, each pair of up to two waiting and two refused, over
 *   a store that counts as aph's does (`AphWhere`'s `unsent`, which
 *   packages/ui/aph `lib/__tests__/sync.test.ts` holds); `voice-send.test.ts`
 *   (VO3) for a recording; `refused-again.test.tsx` for a video and a span,
 *   `practice.test.ts` (KP4) for a hunch, `lib/jobs/__tests__/home.test.ts`
 *   and `running-counts.test.ts` for a Jobs file, `videos.test.ts` for a video whose
 *   takes home deleted; `words.test.ts` for the all clear.
 * - _Tolerance:_ the report says aph is uncounted until its screens have
 *   opened in this launch. A draft counts as waiting while the record is on
 *   this phone alone, and as neither once it is on home, where it goes only
 *   when submitted. A recording tried again whose store doesn't list it is
 *   neither till the next copy pass. The report leaves out one whose copy
 *   for home is gone, which the lane counts as refused.
 *   A video is uncounted until Studio has opened in this launch, as the report
 *   says, and its row, as a hunch's always does, says only where these are
 *   kept, not how many home holds. A version of a video a later one replaced is
 *   neither unless it still goes. What Read aloud keeps waits uncounted by the
 *   mark (#4382). A file of the Jobs record waits uncounted till home has the
 *   steps it is made of, which are counted; one it can't make says so itself.
 *   A change that clashes with home's record is also in the note of what
 *   isn't shown, which says neither waiting nor refused.
 */
import type { AphStore, AphWhere } from "@some-ui/aph"
import { renderHook } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"

import type * as AphModule from "@/lib/home-link/aph"

vi.mock("@/lib/device-backend/native-http", () => ({
  homeRequest: (): never => {
    throw new Error("a count asks home nothing")
  },
}))

vi.mock("@/lib/home-link/compat-read", () => ({
  askCompat: (): Promise<unknown> =>
    Promise.resolve({
      kind: "answered",
      answer: {
        status: 200,
        body: JSON.stringify({
          running: { epoch: 43, version: "0.0.0" },
          supported: true,
          deploy: "none",
        }),
      },
    }),
}))

let aph: typeof AphModule
beforeEach(async () => {
  vi.resetModules()
  aph = await import("@/lib/home-link/aph")
})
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
    homeIs: unused,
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

it("tells aph's store which version home runs, heard before its screens open or after (RFA1)", async () => {
  const { servesRun } = await import("@/lib/home-link/serves-now")
  const homeIs = vi.fn()
  const lane = aph.aphLane({
    store: { ...storeOf({ kind: "device" }, 0), homeIs },
    exchange: () => Promise.resolve({ kind: "synced" }),
    read: () => Promise.resolve({ kind: "synced" }),
  })
  const stop = lane.subscribe(() => undefined)
  expect(homeIs).not.toHaveBeenCalled()
  await servesRun().ask("pull")
  expect(homeIs.mock.calls).toEqual([["43"]])
  stop()
  await servesRun().ask("pull")
  expect(homeIs).toHaveBeenCalledTimes(1)
  lane.subscribe(() => undefined)()
  expect(homeIs).toHaveBeenCalledTimes(2)
})
