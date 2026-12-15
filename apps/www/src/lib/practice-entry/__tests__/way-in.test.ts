/**
 * ENT2: each way into a practice, as the model reads it (RD3b, #3948). The
 * family: every opener (Clock's offer, the foyer's nudge, a reminder, a
 * wing's icon, the practice's own wing, another wing, none) × the page's
 * start (cold, warm, handed on) × staying in or leaving the practice's place.
 */
import { PIPELINES } from "@some-ui/engagement"
import { describe, expect, it } from "vitest"

import { PRACTICES } from "@/lib/clock/types"
import { PRACTICE_HOME } from "@/lib/wings"

import type {
  Entered,
  EntryInput,
  EntryState,
  Mark,
} from "@/lib/practice-entry/way-in"
import { NO_ENTRY, practiceAt, stepEntry } from "@/lib/practice-entry/way-in"

/** Runs `inputs` from no entry, giving each place the next id. */
function run(inputs: ReadonlyArray<EntryInput | string>): {
  state: EntryState
  entered: Array<Entered>
} {
  let state = NO_ENTRY
  let n = 0
  const entered: Array<Entered> = []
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
const back: EntryInput = { k: "front", started: false }
const iconMark: Mark = { practice: null, way: { route: "direct" } }
const mark = (m: Mark): EntryInput => ({ k: "mark", mark: m })
const offerMark = mark({
  practice: "topik",
  way: { route: "clock-offer", offer: "planned-hour-topik-1-2" },
})

describe("ENT2: where each practice is done", () => {
  it("is where the registry says its way in is offered, and its home is one of them", () => {
    for (const practice of PRACTICES) {
      const ways = PIPELINES.flatMap((p) =>
        p.affordances.filter(
          (a) =>
            a.id === "practice-entry" &&
            a.routes.some((route) => practiceAt(route) === practice)
        )
      )
      expect(ways, practice).toHaveLength(1)
      for (const way of ways) {
        expect(way.routes, practice).toContain(PRACTICE_HOME[practice])
        for (const route of way.routes)
          expect(practiceAt(route), route).toBe(practice)
      }
    }
  })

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
    expect(
      run([{ k: "began", launch: "cold", mark: iconMark }, "/practice"]).entered
    ).toEqual([expect.objectContaining({ route: "direct", launch: "cold" })])
    expect(
      run([cold, "/clock", back, mark(iconMark), "/practice"]).entered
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

  it("the screen locked, or the app put away and back on the same screen, is the same way in", () => {
    const { state, entered } = run([
      cold,
      "/clock",
      offerMark,
      "/sessions/s1",
      back,
      "/practice",
      "/sessions/s2",
    ])
    expect(entered).toEqual([
      expect.objectContaining({
        entry: "e2",
        route: "clock-offer",
        launch: "cold",
      }),
    ])
    expect(state.current).toEqual({ topik: "e2" })
  })

  // A wing's icon on an open app: MainActivity's someui:wing, which the
  // runtime reads as the app already open (markWingIcon).
  const wing: ReadonlyArray<EntryInput> = [back, mark(iconMark)]
  it.each([
    ["the app shown before the tap", [back, ...wing, "/practice"]],
    [
      "the app shown between the tap and its place",
      [...wing, back, "/practice"],
    ],
    ["the app shown after the place", [...wing, "/practice", back]],
  ] satisfies ReadonlyArray<[string, ReadonlyArray<EntryInput | string>]>)(
    "a wing's icon tapped while inside the practice is one way in of its own, warm, whatever order the page hears (%s)",
    (_, tap) => {
      const { state, entered } = run([
        cold,
        "/clock",
        offerMark,
        "/sessions/s1",
        ...tap,
        "/sessions/s2",
      ])
      expect(entered).toEqual([
        expect.objectContaining({ entry: "e2", route: "clock-offer" }),
        expect.objectContaining({
          entry: "e3",
          route: "direct",
          launch: "warm",
        }),
      ])
      expect(state.current).toEqual({ topik: "e3" })
    }
  )

  it("a page that loaded hidden is still the app starting once it shows", () => {
    const { entered } = run([
      cold,
      { k: "front", started: true },
      "/foyer",
      "/practice",
    ])
    expect(entered).toEqual([expect.objectContaining({ launch: "cold" })])
  })
})
