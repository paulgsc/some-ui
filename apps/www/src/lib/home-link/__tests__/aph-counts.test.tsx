/**
 * @vitest-environment jsdom
 *
 * **WOR1: what waits for home and what home didn't take are told apart, each
 * once, and no lane is all clear over either.**
 *
 * - _Claim:_ each record of a kind this phone sends home, kept here and not
 *   on home, is counted once by its lane, as waiting to go home or as one
 *   home didn't take; the phone's report to home gives the same numbers; and
 *   a lane's mark says up to date only when it counts neither.
 * - _Family:_ every kind a lane sends (`LaneKinds` in `../lanes`) × waiting,
 *   or refused where home's refusal is kept; a kept lesson on the phone's own
 *   shelf, home's, only cached, or gone from home since; a pace held back till
 *   home's are joined; what waits for home to serve this build, served or not;
 *   an interview week's take no send names yet, its page up or not (IW20),
 *   or never, another phone's newer one standing over it;
 *   where aph's record is kept
 *   (this phone, home) × what of it is there (nothing, only waiting, only refused, both) × who reads it (the
 *   mark, the report); a recording refused, then tried again; a video, a
 *   span, a hunch and a Jobs file refused, and going again under another
 *   version of home;
 *   a video refused, or whose takes home deleted for good, replaced by a later
 *   version or not; every lane × waiting or not × refused or not.
 * - _Proof:_ a lane that leaves out a kind it sends, or a kind no lane names,
 *   doesn't compile (`LaneKindCounts`, `EveryKindSent`);
 *   `lane-counts.test.ts` holds each lane of several kinds to the report, a
 *   number of its own for each kind; `refused-again.test.tsx` refuses one of every
 *   `RefusedKind` but a note around a session, which `practice.test.ts` does;
 *   `korean-counts.test.ts` holds a lesson and a pace as they move, and
 *   `interview-sends-itself.test.ts` an interview week's take.
 *   Then this file, each pair of up to two waiting and two refused, over
 *   a store that counts as aph's does (`AphWhere`'s `unsent`, which
 *   packages/ui/aph `lib/__tests__/sync.test.ts` holds); `voice-send.test.ts`
 *   (VO3) for a recording; `refused-again.test.tsx` for a video and a span,
 *   `practice.test.ts` (KP4) for a hunch, `lib/jobs/__tests__/home.test.ts`
 *   and `running-counts.test.ts` for a Jobs file, `videos.test.ts` for a
 *   video whose takes home deleted; `words.test.ts` for the all clear.
 * - _Tolerance:_ the report says aph is uncounted until its screens have
 *   opened in this launch. A draft counts as waiting while the record is on
 *   this phone alone, and as neither once it is on home, where it goes only
 *   when submitted. A recording tried again whose store doesn't list it is
 *   neither till the next copy pass. The report leaves out one whose copy
 *   for home is gone, which the lane counts as refused.
 *   A video is uncounted until Studio has opened in this launch, as the report
 *   says, and its row, as a hunch's always does, says only where these are
 *   kept, not how many home holds. A version of a video a later one replaced is
 *   neither unless it still goes. What Read aloud keeps, the lens and LeetType's sessions are uncounted till their package
 *   has loaded, a shelf item till the shelf is read, and Studio's answers till
 *   it has opened. What home refused of a kind whose refusal isn't kept is
 *   sent again at the next run, so it waits. A file of the Jobs record waits
 *   uncounted till home has the steps it is made of, which are counted; one it can't make says so itself.
 *   A lesson cached under an earlier pairing isn't counted till it is back on
 *   the phone's own shelf; the shelf says how many. A pace home knows more of,
 *   where the phone had no room to join them, waits though it is never sent.
 *   A note set aside, or a take moved between Takes' stations, that home
 *   hasn't heard of isn't counted: home has the recording. A shelf item home
 *   refused and changed since waits, though the app's one-time notice, not put
 *   away yet, still names it.
 *   A change that clashes with home's record is also in the note of what
 *   isn't shown, which says neither waiting nor refused.
 */
import type { AphStore, AphWhere } from "@some-ui/aph"
import { renderHook } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"

import type * as AphModule from "@/lib/home-link/aph"
import { laneTotals } from "@/lib/home-link/lanes"
import type { Pairing } from "@/lib/home-link/model"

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
  const { result } = renderHook(() => laneTotals(lane.useCounts()))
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

it("tells aph's exchange once the phone has left the pairing its run goes by (LOA1)", async () => {
  const { laneExchange } = await import("@/lib/home-link/kept-runtime")
  let now: Pairing = { kind: "paired", id: "p1" }
  const told: Array<boolean> = []
  const lane = aph.aphLane({
    store: storeOf(
      {
        kind: "home",
        unsent: 0,
        refused: [],
        hidden: 0,
        edits: 0,
        pulled: true,
      },
      0
    ),
    exchange: (_store, _send, stands) => {
      told.push(stands())
      now = { kind: "paired", id: "p2" }
      told.push(stands())
      return Promise.resolve({ kind: "synced" })
    },
    read: () => Promise.resolve({ kind: "synced" }),
  })
  await laneExchange(
    lane,
    () => now
  )(() => Promise.resolve({ status: 200, body: "{}" }))
  expect(told).toEqual([true, false])
})
