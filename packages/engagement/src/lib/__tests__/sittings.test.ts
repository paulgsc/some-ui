import { flowEnding, nextStep } from "@engagement/lib/flow"
import { PIPELINES } from "@engagement/lib/pipelines"
import type { Affordance, Pipeline } from "@engagement/lib/registry"
import type { SittingLeft } from "@engagement/lib/sittings"
import { sittingsOf } from "@engagement/lib/sittings"
import { describe, expect, it } from "vitest"

const card: Affordance = {
  id: "card",
  surface: "apk",
  name: "A card",
  routes: ["/rust-rounds"],
  offer: null,
  emits: ["taken", "left"],
  touches: true,
  places: [
    { id: "read", name: "Reading" },
    { id: "say-it", name: "Saying it" },
  ],
  flow: { finishedAt: [], exercisedAt: ["say-it"], partWayAt: ["read"] },
}

const REGISTRY: ReadonlyArray<Pipeline> = [
  {
    id: "rust-rounds",
    name: "Rust Rounds",
    wing: "practice",
    domain: "rust",
    opened: { kind: "not-measured", why: "Not yet." },
    affordances: [
      card,
      {
        ...card,
        id: "week-ticket",
        places: [{ id: "ticket-1", name: "First" }],
        flow: undefined,
      },
      { ...card, id: "old-card", retired: true },
    ],
  },
]

const MIN = 60_000
const T0 = Date.UTC(2026, 11, 7, 18)
const iso = (minutes: number): string =>
  new Date(T0 + minutes * MIN).toISOString()

/** A `left` of the card from minute `from` to `at`, at `place`, gone to `next`. */
const left = (
  from: number,
  at: number,
  place: string,
  next?: string,
  over: Partial<SittingLeft> = {}
): SittingLeft => ({
  pipeline: "rust-rounds",
  affordance: "card",
  surface: "apk",
  startedAt: iso(from),
  at: iso(at),
  place,
  ...(next === undefined ? {} : { next }),
  ...over,
})

const WINDOW = 10 * MIN

describe("CLS1: where a left's next goes, and what leaving a flow means", () => {
  it("tells a step within the item, the affordance come on again, and leaving it", () => {
    expect(nextStep(card, "say-it")).toBe("within")
    expect(nextStep(card, "card.read")).toBe("again")
    expect(nextStep(card, "card.nowhere")).toBe("out")
    expect(nextStep(card, "week-ticket.ticket-1")).toBe("out")
    expect(nextStep(card, "elsewhere")).toBe("out")
  })

  it("reads each flow list, and null for a place none names or no flow", () => {
    const flow = {
      finishedAt: ["end"],
      exercisedAt: ["say-it"],
      partWayAt: ["read"],
    }
    expect(flowEnding({ flow }, "end")).toBe("finished")
    expect(flowEnding({ flow }, "say-it")).toBe("exercised")
    expect(flowEnding({ flow }, "read")).toBe("part-way")
    expect(flowEnding({ flow }, "other")).toBeNull()
    expect(flowEnding({}, "end")).toBeNull()
  })

  it("reads every flow of the registry the same as its lists say", () => {
    for (const p of PIPELINES)
      for (const a of p.affordances)
        for (const place of a.places ?? []) {
          const said = flowEnding(a, place.id)
          if (a.flow === undefined) expect(said).toBeNull()
          else
            expect(said !== null, `${a.id}/${place.id}`).toBe(
              [
                ...a.flow.finishedAt,
                ...a.flow.exercisedAt,
                ...a.flow.partWayAt,
              ].includes(place.id)
            )
        }
  })
})

describe("CLS1: sittings from lefts", () => {
  it("ends as far as any of its places reached, wherever it was last left: a card said, then Next, then gone", () => {
    expect(
      sittingsOf(
        [
          left(0, 3, "read", "say-it"),
          left(3, 5, "say-it", "card.read"),
          left(5, 6, "read", "elsewhere"),
        ],
        REGISTRY,
        WINDOW
      ).map((x) => [x.place, x.ending])
    ).toEqual([["read", "exercised"]])
    // A stretch rejoined after the app was put away keeps what it reached.
    expect(
      sittingsOf(
        [left(0, 3, "say-it"), left(4, 6, "read", "elsewhere")],
        REGISTRY,
        WINDOW
      ).map((x) => x.ending)
    ).toEqual(["exercised"])
    // A sitting that ends is not carried into the next one.
    expect(
      sittingsOf(
        [left(0, 3, "say-it", "elsewhere"), left(4, 6, "read", "elsewhere")],
        REGISTRY,
        WINDOW
      ).map((x) => x.ending)
    ).toEqual(["exercised", "part-way"])
  })

  it("carries a sitting on through its own places and ends it where it leaves", () => {
    expect(
      sittingsOf(
        [
          left(0, 5, "read", "say-it"),
          left(5, 9, "say-it", "card.read"),
          left(9, 12, "read", "say-it"),
          left(12, 20, "say-it", "elsewhere"),
        ],
        REGISTRY,
        WINDOW
      )
    ).toEqual([
      {
        pipeline: "rust-rounds",
        affordance: "card",
        surface: "apk",
        from: iso(0),
        until: iso(20),
        place: "say-it",
        ending: "exercised",
      },
    ])
  })

  it("reads lefts in at order, whatever order they come in", () => {
    const got = sittingsOf(
      [left(12, 20, "say-it", "elsewhere"), left(0, 12, "read", "say-it")],
      REGISTRY,
      WINDOW
    )
    expect(got.map((s) => [s.from, s.until, s.place])).toEqual([
      [iso(0), iso(20), "say-it"],
    ])
  })

  it("starts a new sitting after one that left", () => {
    const got = sittingsOf(
      [
        left(0, 5, "read", "week-ticket.ticket-1"),
        left(6, 8, "read", "elsewhere"),
      ],
      REGISTRY,
      WINDOW
    )
    expect(got.map((s) => [s.from, s.until, s.ending])).toEqual([
      [iso(0), iso(5), "part-way"],
      [iso(6), iso(8), "part-way"],
    ])
  })

  it("rejoins a sitting put away when its next place came on within the window", () => {
    const got = sittingsOf(
      [left(0, 5, "read"), left(5 + 10, 30, "say-it", "elsewhere")],
      REGISTRY,
      WINDOW
    )
    expect(got.map((s) => [s.from, s.until])).toEqual([[iso(0), iso(30)]])
  })

  it("ends a sitting put away when nothing came on within the window", () => {
    const got = sittingsOf(
      [left(0, 5, "read"), left(5 + 11, 30, "say-it")],
      REGISTRY,
      WINDOW
    )
    expect(got.map((s) => [s.from, s.until, s.ending])).toEqual([
      [iso(0), iso(5), "part-way"],
      [iso(16), iso(30), "exercised"],
    ])
  })

  it("CLS1 (RD3b): a sitting knows the way in it began under, and another way in is its own sitting", () => {
    const got = sittingsOf(
      [
        left(0, 5, "read", undefined, { entry: "offer-way" }),
        left(5 + 2, 12, "say-it", "say-it"),
        left(12, 14, "read", undefined, { entry: "offer-way" }),
        // Put away, then reached again directly within the window.
        left(14 + 3, 30, "say-it", "elsewhere", { entry: "direct-way" }),
        left(40, 45, "read", "elsewhere"),
      ],
      REGISTRY,
      WINDOW
    )
    expect(got.map((s) => [s.from, s.until, s.entry])).toEqual([
      [iso(0), iso(14), "offer-way"],
      [iso(17), iso(30), "direct-way"],
      // Home held no way in for it: unknown, never direct.
      [iso(40), iso(45), undefined],
    ])
    expect("entry" in got[2]!).toBe(false)
  })

  it("CLS1 (RD3b): a sitting begun under no known way in is never credited to a later one", () => {
    const got = sittingsOf(
      [left(0, 5, "read"), left(6, 9, "say-it", "elsewhere", { entry: "w" })],
      REGISTRY,
      WINDOW
    )
    expect(got.map((s) => s.entry)).toEqual([undefined, "w"])
  })

  it("ends a carried-on sitting whose next left began past the window: the rows between were lost", () => {
    const got = sittingsOf(
      [left(0, 5, "read", "say-it"), left(60, 65, "say-it")],
      REGISTRY,
      WINDOW
    )
    expect(got.map((s) => [s.from, s.until])).toEqual([
      [iso(0), iso(5)],
      [iso(60), iso(65)],
    ])
  })

  it("keeps each affordance and surface its own sitting, earliest first", () => {
    const got = sittingsOf(
      [
        left(0, 30, "say-it"),
        left(2, 4, "ticket-1", undefined, { affordance: "week-ticket" }),
        left(1, 3, "read", undefined, { surface: "web" }),
      ],
      [
        {
          ...REGISTRY[0]!,
          affordances: [
            ...REGISTRY[0]!.affordances,
            { ...card, surface: "web" },
          ],
        },
      ],
      WINDOW
    )
    expect(got.map((s) => [s.affordance, s.surface, s.ending])).toEqual([
      ["card", "apk", "exercised"],
      ["card", "web", "part-way"],
      ["week-ticket", "apk", null],
    ])
  })

  it("leaves out unknown and retired affordances, and times that don't read", () => {
    expect(
      sittingsOf(
        [
          left(0, 5, "read", undefined, { affordance: "old-card" }),
          left(0, 5, "read", undefined, { affordance: "no-such" }),
          left(0, 5, "read", undefined, { pipeline: "no-such" }),
          left(0, 5, "read", undefined, { at: "not a time" }),
        ],
        REGISTRY,
        WINDOW
      )
    ).toEqual([])
  })
})
