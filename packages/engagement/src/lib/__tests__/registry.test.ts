import { EVENT_KINDS, VISIT_ENDINGS } from "@engagement/lib/events"
import { PIPELINES, UNMEASURED } from "@engagement/lib/pipelines"
import type { Affordance, Pipeline } from "@engagement/lib/registry"
import { findRegistryProblems } from "@engagement/lib/registry"
import { describe, expect, it } from "vitest"

/** Machinery's words, which never reach the owner (CLAUDE.md, "State in the person's terms"). */
const MACHINERY =
  /\b(event|events|telemetry|funnel|affordance|pipeline|route|sync|grant|status|payload|id)\b/i

const affordance = (over: Partial<Affordance> = {}): Affordance => ({
  id: "a-thing",
  surface: "apk",
  name: "A thing",
  routes: ["/somewhere"],
  offer: "listed",
  emits: ["offered", "taken", "passed-over"],
  touches: true,
  ...over,
})

const pipeline = (
  affordances: ReadonlyArray<Affordance>,
  opened: Pipeline["opened"] = { kind: "not-measured", why: "Not yet." }
): Pipeline => ({
  id: "a-pipeline",
  name: "A pipeline",
  wing: "practice",
  domain: "practice",
  opened,
  affordances,
})

describe("the registry", () => {
  it("holds its own shape", () => {
    expect(findRegistryProblems(PIPELINES, UNMEASURED)).toEqual([])
  })

  it("says how each module's opening is known, and only aph, Jobs, Quickfire and Rust Rounds (RR32) know it at their root (#3338)", () => {
    expect(
      PIPELINES.filter((p) => p.opened.kind === "root")
        .map((p) => p.id)
        .sort()
    ).toEqual(["aph", "jobs", "quickfire", "rust-rounds"])
    for (const p of PIPELINES) {
      if (p.opened.kind === "not-measured") {
        expect(p.opened.why, p.id).not.toMatch(MACHINERY)
      }
    }
  })

  it("refuses an opening at a root it doesn't offer, or one that sends nothing when shown", () => {
    const said = affordance({
      id: "said-only",
      offer: null,
      emits: ["said"],
      answers: [{ id: "why", name: "Why" }],
    })
    expect(
      findRegistryProblems(
        [pipeline([affordance()], { kind: "root", affordance: "elsewhere" })],
        []
      )
    ).toEqual(["a-pipeline: opened at elsewhere, which it doesn't offer"])
    expect(
      findRegistryProblems(
        [
          pipeline([affordance(), said], {
            kind: "root",
            affordance: "said-only",
          }),
        ],
        []
      )
    ).toEqual(["a-pipeline: its root said-only sends nothing when shown"])
    expect(
      findRegistryProblems(
        [pipeline([affordance()], { kind: "not-measured", why: " " })],
        []
      )
    ).toEqual(["a-pipeline: says why its opening is not measured"])
  })

  it("lists every pipeline the epic names", () => {
    expect(PIPELINES.map((p) => p.id)).toEqual(
      expect.arrayContaining([
        "topik",
        "rust-rounds",
        "leetype",
        "honeycomb",
        "studio",
        "game-day",
        "jobs",
        "aph",
        "lessons",
        "resume",
      ])
    )
  })

  it("names everything in the owner's words", () => {
    const words = [
      ...PIPELINES.flatMap((p) => [
        p.name,
        ...p.affordances.flatMap((a) => [
          a.name,
          ...(a.places ?? []).map((c) => c.name),
          ...(a.answers ?? []).map((c) => c.name),
        ]),
      ]),
      ...VISIT_ENDINGS.map((e) => e.name),
    ]
    for (const word of words) expect(word, word).not.toMatch(MACHINERY)
  })

  it("names each event kind somewhere it can happen", () => {
    const emitted = new Set(
      PIPELINES.flatMap((p) => p.affordances.flatMap((a) => a.emits))
    )
    expect([...emitted].sort()).toEqual([...EVENT_KINDS].sort())
  })

  it.each([
    [
      "an id that is not lowercase words",
      [pipeline([affordance({ id: "Read Aloud" })])],
      "lowercase",
    ],
    [
      "an affordance listed twice on its surface",
      [pipeline([affordance(), affordance()])],
      "twice on its surface",
    ],
    [
      "an offer that emits no offered",
      [pipeline([affordance({ emits: ["taken"] })])],
      "exactly when it has an offer",
    ],
    [
      "a passed-over with nothing offered",
      [
        pipeline([
          affordance({ offer: null, emits: ["taken", "passed-over"] }),
        ]),
      ],
      "only an offer can be passed over",
    ],
    [
      "a left with no places",
      [pipeline([affordance({ emits: ["offered", "taken", "left"] })])],
      "exactly when it names places",
    ],
    [
      "places with no left",
      [pipeline([affordance({ places: [{ id: "here", name: "Here" }] })])],
      "exactly when it names places",
    ],
    [
      "a left of what was never taken",
      [
        pipeline([
          affordance({
            emits: ["offered", "left"],
            places: [{ id: "here", name: "Here" }],
          }),
        ]),
      ],
      "only what was taken can be left",
    ],
    [
      "a way in that is also taken",
      [pipeline([affordance({ offer: null, emits: ["entered", "taken"] })])],
      "a way in emits entered and nothing else",
    ],
    [
      "a said with no answers",
      [pipeline([affordance({ emits: ["offered", "said"] })])],
      "exactly when it names answers",
    ],
    [
      "a place a left's next keeps for where it can't name",
      [
        pipeline([
          affordance({
            emits: ["offered", "taken", "left"],
            places: [{ id: "elsewhere", name: "Elsewhere" }],
          }),
        ]),
      ],
      "no place is elsewhere",
    ],
    [
      "a flow naming a place it doesn't have",
      [
        pipeline([
          affordance({
            emits: ["offered", "taken", "left"],
            places: [{ id: "here", name: "Here" }],
            flow: { finishedAt: ["there"], exercisedAt: [], partWayAt: [] },
          }),
        ]),
      ],
      "flow place there is not one of its places",
    ],
    [
      "a flow naming a place both finished and part-way",
      [
        pipeline([
          affordance({
            emits: ["offered", "taken", "left"],
            places: [{ id: "here", name: "Here" }],
            flow: {
              finishedAt: ["here"],
              exercisedAt: [],
              partWayAt: ["here"],
            },
          }),
        ]),
      ],
      "a flow names a place once",
    ],
    [
      "a flow naming a place both finished and exercised",
      [
        pipeline([
          affordance({
            emits: ["offered", "taken", "left"],
            places: [{ id: "here", name: "Here" }],
            flow: {
              finishedAt: ["here"],
              exercisedAt: ["here"],
              partWayAt: [],
            },
          }),
        ]),
      ],
      "a flow names a place once",
    ],
    [
      "a flow's exercise at a place it doesn't have",
      [
        pipeline([
          affordance({
            emits: ["offered", "taken", "left"],
            places: [{ id: "here", name: "Here" }],
            flow: { finishedAt: [], exercisedAt: ["there"], partWayAt: [] },
          }),
        ]),
      ],
      "flow place there is not one of its places",
    ],
    [
      "a pipeline whose every affordance is retired",
      [pipeline([affordance({ retired: true })])],
      "offers nothing",
    ],
  ] as const)("refuses %s", (_, pipelines, message) => {
    expect(findRegistryProblems(pipelines, []).join("\n")).toContain(message)
  })

  it("allows the same id on the other surface, meaning the same thing there", () => {
    expect(
      findRegistryProblems(
        [pipeline([affordance(), affordance({ surface: "web" })])],
        []
      )
    ).toEqual([])
  })

  it("refuses a route both unmeasured and offered on", () => {
    expect(
      findRegistryProblems(
        [pipeline([affordance()])],
        [{ route: "/somewhere", why: "a setting" }]
      ).join("\n")
    ).toContain("unmeasured, yet")
  })
})

describe("CLK6: the interview week is a flow", () => {
  it("names its exercises, each one of its places", () => {
    const interview = PIPELINES.find((p) => p.id === "jobs")?.affordances.find(
      (a) => a.id === "interview-week" && a.surface === "apk"
    )
    expect(interview?.flow?.exercisedAt).toEqual(["study", "aloud", "read"])
    expect(findRegistryProblems(PIPELINES, UNMEASURED)).toEqual([])
  })
})

describe("CLP1, CLP2: the practices whose places fire are flows (CLK14)", () => {
  const of = (pipeline: string, id: string): Affordance | undefined =>
    PIPELINES.find((p) => p.id === pipeline)?.affordances.find(
      (a) => a.id === id && a.surface === "apk"
    )

  it.each(["routine-read-aloud", "ready-set"])(
    "reads TOPIK's %s by where its set was left",
    (id) => {
      expect(of("topik", id)?.flow).toEqual({
        finishedAt: ["summary", "time-up"],
        exercisedAt: ["listening", "echo", "meaning"],
        partWayAt: ["letters", "your-turn"],
      })
      expect(of("topik", id)?.places?.map((place) => place.id)).toContain(
        "time-up"
      )
    }
  )

  it("reads a Rust Rounds card by whether anything was said on it, and never as finished", () => {
    expect(of("rust-rounds", "card")?.flow).toEqual({
      finishedAt: [],
      exercisedAt: ["say-it"],
      partWayAt: ["read"],
    })
  })

  it("leaves the grammar lens and a week's ticket without a flow", () => {
    expect(of("topik", "routine-lens")?.flow).toBeUndefined()
    expect(of("rust-rounds", "week-ticket")?.flow).toBeUndefined()
    expect(findRegistryProblems(PIPELINES, UNMEASURED)).toEqual([])
  })
})
