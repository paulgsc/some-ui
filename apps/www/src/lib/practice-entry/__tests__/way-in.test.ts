/**
 * ENT2: each way into a practice, as the model reads it (RD3b, #3948). The
 * family: every opener (Clock's offer, the foyer's nudge, a reminder, a
 * wing's icon, the practice's own wing, another wing, none) × the page's
 * start (cold, warm, handed on) × staying in or leaving the practice's place.
 */
import { describe, expect, it } from "vitest"

import type { EntryInput, EntryState, Mark } from "@/lib/practice-entry/way-in"
import { NO_ENTRY, practiceAt, stepEntry } from "@/lib/practice-entry/way-in"

/** Runs `inputs` from no entry, giving each place the next id. */
function run(inputs: ReadonlyArray<EntryInput | string>): {
  state: EntryState
  entered: Array<unknown>
} {
  let state = NO_ENTRY
  let n = 0
  const entered: Array<unknown> = []
  for (const input of inputs) {
    const next = stepEntry(
      state,
      typeof input === "string"
        ? { k: "at", path: input, id: `e${String(++n)}` }
        : input
    )
    state = next.state
    if (next.entered !== null) entered.push(next.entered)
  }
  return { state, entered }
}

const cold: EntryInput = { k: "began", launch: "cold", mark: null }
const mark = (m: Mark): EntryInput => ({ k: "mark", mark: m })
const offerMark = mark({
  practice: "topik",
  way: { route: "clock-offer", offer: "planned-hour-topik-1-2" },
})

describe("ENT2: where each practice is done", () => {
  it.each([
    ["/practice", "topik"],
    ["/sessions/abc", "topik"],
    ["/rust-rounds", "rust-rounds"],
    ["/jobs/interview/q/7/say", "interview"],
    ["/jobs", null],
    ["/clock", null],
    ["/practices", null],
  ])("%s is %s's", (path, practice) => {
    expect(practiceAt(path)).toBe(practice)
  })
})

describe("ENT2: how each way in was reached", () => {
  it("Now's Open is Clock's suggestion, with its offer, launched as the stretch was", () => {
    const { entered } = run([cold, "/clock", offerMark, "/practice"])
    expect(entered).toEqual([
      {
        practice: "topik",
        entry: "e2",
        route: "clock-offer",
        launch: "cold",
        offer: "planned-hour-topik-1-2",
      },
    ])
  })

  it("the foyer's nudge is Clock's suggestion with no offer", () => {
    const { entered } = run([
      cold,
      "/foyer",
      mark({ practice: "rust-rounds", way: { route: "clock-offer" } }),
      "/rust-rounds",
    ])
    expect(entered).toEqual([
      expect.objectContaining({
        route: "clock-offer",
        practice: "rust-rounds",
      }),
    ])
    expect(entered[0]).not.toHaveProperty("offer")
  })

  it("a reminder handed on by its reload is the reminder, as warm as the tap", () => {
    const { entered } = run([
      {
        k: "began",
        launch: "warm",
        mark: { practice: null, way: { route: "reminder" } },
      },
      "/practice",
    ])
    expect(entered).toEqual([
      { practice: "topik", entry: "e1", route: "reminder", launch: "warm" },
    ])
  })

  it("a wing's icon is direct, cold on a page it started, warm on one already open", () => {
    const iconMark: Mark = { practice: null, way: { route: "direct" } }
    expect(
      run([{ k: "began", launch: "cold", mark: iconMark }, "/practice"]).entered
    ).toEqual([expect.objectContaining({ route: "direct", launch: "cold" })])
    expect(
      run([cold, "/clock", { k: "warm" }, mark(iconMark), "/practice"]).entered
    ).toEqual([expect.objectContaining({ route: "direct", launch: "warm" })])
  })

  it("from the practice's own wing or the foyer it is direct; from another wing, other", () => {
    expect(run([cold, "/foyer", "/rust-rounds"]).entered).toEqual([
      expect.objectContaining({ route: "direct" }),
    ])
    expect(run([cold, "/jobs", "/jobs/interview"]).entered).toEqual([
      expect.objectContaining({ practice: "interview", route: "direct" }),
    ])
    expect(run([cold, "/clock", "/practice"]).entered).toEqual([
      expect.objectContaining({ route: "other" }),
    ])
  })

  it("a page that starts inside a practice nothing opened it at is unknown", () => {
    expect(run([cold, "/sessions/abc"]).entered).toEqual([
      expect.objectContaining({ route: "unknown", launch: "cold" }),
    ])
  })

  it("a mark for another practice, or one gone nowhere, leads no way in after it", () => {
    // The mark is used once, by the next place, wherever that is.
    expect(
      run([cold, "/clock", offerMark, "/clock/facts", "/clock", "/practice"])
        .entered
    ).toEqual([expect.objectContaining({ route: "other" })])
    expect(
      run([
        cold,
        "/clock",
        mark({ practice: "interview", way: { route: "clock-offer" } }),
        "/practice",
      ]).entered
    ).toEqual([expect.objectContaining({ route: "other" })])
  })
})

describe("ENT2: one way in, until another", () => {
  it("steps within the practice are no new way in, and the way in holds after leaving", () => {
    const { state, entered } = run([
      cold,
      "/clock",
      offerMark,
      "/practice",
      "/sessions/abc",
      "/practice",
      "/clock",
    ])
    expect(entered).toHaveLength(1)
    // Its last `left`, sent as the owner leaves, still names it.
    expect(state.current).toEqual({ topik: "e2" })
  })

  it("a later way in is its own, never credited to the offer before it", () => {
    const { state, entered } = run([
      cold,
      "/clock",
      offerMark,
      "/practice",
      "/clock",
      "/foyer",
      "/practice",
    ])
    expect(entered).toEqual([
      expect.objectContaining({ entry: "e2", route: "clock-offer" }),
      expect.objectContaining({ entry: "e5", route: "direct" }),
    ])
    expect(state.current).toEqual({ topik: "e5" })
  })

  it("each practice keeps its own newest way in", () => {
    const { state } = run([cold, "/foyer", "/practice", "/rust-rounds"])
    expect(state.current).toEqual({ topik: "e2", "rust-rounds": "e3" })
  })

  it("coming back to the front makes the next way in warm, not a way in itself", () => {
    const { entered } = run([
      cold,
      "/practice",
      { k: "warm" },
      "/practice",
      "/foyer",
      "/practice",
    ])
    expect(entered).toEqual([
      expect.objectContaining({ entry: "e1", launch: "cold" }),
      expect.objectContaining({ entry: "e4", launch: "warm" }),
    ])
  })
})
