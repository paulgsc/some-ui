import { PROMO_POLICY, scenePictures } from "@video-render/turn-pictures"
import type { SceneSlot, TurnPicture } from "@video-render/turn-pictures"
import { wayIn, wayTaps } from "@video-render/zoom"
import { describe, expect, it } from "vitest"

const slot = (turn: string, durationMs = 1_000, card = false): SceneSlot => ({
  turn,
  durationMs,
  card,
})

const chart: TurnPicture = {
  turn: "t1",
  picture: { kind: "still", source: "stills/chart.png" },
}

const promo = (turn: string, ms: number): TurnPicture => ({
  turn,
  picture: { kind: "promo", source: "promos/walk.mp4", ms },
})

describe("scenePictures (#3827)", () => {
  it("holds a picture over the turns after it, the owner's included, until a card", () => {
    const shown = scenePictures(
      [slot("t0"), slot("t1"), slot("o1"), slot("t2"), slot("t3", 1_000, true)],
      [chart]
    )
    expect([...shown.keys()]).toEqual(["t1", "o1", "t2"])
    expect(shown.get("o1")).toEqual({
      kind: "still",
      source: "stills/chart.png",
    })
  })

  it("ends a hold at the next picture, and keeps a still's content", () => {
    const content = { x: 10, y: 20, width: 300, height: 200 }
    const shown = scenePictures(
      [slot("t1"), slot("t2"), slot("t3")],
      [
        chart,
        {
          turn: "t2",
          picture: { kind: "still", source: "stills/code.png", content },
        },
      ]
    )
    expect(shown.get("t1")).toMatchObject({ source: "stills/chart.png" })
    expect(shown.get("t3")).toEqual({
      kind: "still",
      source: "stills/code.png",
      content,
    })
  })

  it("plays a held promo on from where the scene before left off", () => {
    const shown = scenePictures(
      [slot("t1", 1_500), slot("o1", 2_000), slot("t2", 1_000)],
      [promo("t1", 10_000)]
    )
    expect(
      ["t1", "o1", "t2"].map((t) => {
        const p = shown.get(t)
        return p?.kind === "capture" ? p.inMs : null
      })
    ).toEqual([0, 1_500, 3_500])
    expect(shown.get("t1")).toMatchObject({
      kind: "capture",
      source: "promos/walk.mp4",
      speed: 1,
      framing: { mode: "full" },
    })
  })

  it("starts a promo over when what is left can't cover the scene", () => {
    const ms = 4_000
    const shown = scenePictures(
      [slot("t1", 2_000), slot("t2", 2_000 - PROMO_POLICY.tailMs + 1)],
      [promo("t1", ms)]
    )
    const t2 = shown.get("t2")
    expect(t2?.kind === "capture" ? t2.inMs : null).toBe(0)
  })

  it("plays a promo shorter than its scene to its end, and holds that frame", () => {
    const shown = scenePictures([slot("t1", 12_000)], [promo("t1", 6_000)])
    expect(shown.get("t1")).toMatchObject({ inMs: 0, outMs: 6_000 })
    const fits = scenePictures([slot("t1", 1_000)], [promo("t1", 6_000)])
    expect(fits.get("t1")).not.toHaveProperty("outMs")
  })

  it("plays an episode's own clip once, then holds its last frame, and again where it is named again (C2745)", () => {
    const clip = (turn: string): TurnPicture => ({
      turn,
      picture: {
        kind: "promo",
        source: "clips/queue.mp4",
        ms: 4_000,
        once: true,
      },
    })
    // Drawn to its turns exactly; then held past its end; then a second card.
    const shown = scenePictures(
      ["t1", "t2", "t3", "t4"].map((t) => slot(t, 2_000)),
      [clip("t1"), clip("t4")]
    )
    const at = ["t1", "t2", "t3", "t4"].map((t) => {
      const p = shown.get(t)
      return p?.kind === "capture" ? [p.inMs, p.outMs ?? null] : null
    })
    expect(at).toEqual([
      [0, null],
      [2_000, null],
      [4_000 - PROMO_POLICY.frameMs, 4_000],
      [0, null],
    ])
  })

  it("continues a promo shown again later from where it last left off", () => {
    const shown = scenePictures(
      [slot("t1", 1_000), slot("t2", 1_000, true), slot("t3", 1_000)],
      [promo("t1", 10_000), promo("t3", 10_000)]
    )
    expect(shown.has("t2")).toBe(false)
    const t3 = shown.get("t3")
    expect(t3?.kind === "capture" ? t3.inMs : null).toBe(1_000)
  })
})

describe("a walk of the app (C2742)", () => {
  const walk: TurnPicture = {
    turn: "t1",
    picture: {
      kind: "walk",
      walk: {
        schema: "some-ui.walk/1",
        app: "study",
        version: "abc",
        viewport: { width: 412, height: 732, scale: 3 },
        snips: [
          { file: "snips/01.png", label: "Foyer", atMs: 0 },
          { file: "snips/02.png", label: "Practice", atMs: 2_000 },
        ],
        taps: [{ label: "Practice", atMs: 1_600, x: 10, y: 20 }],
        lengthMs: 4_000,
      },
      files: ["study-01.png", "study-02.png"],
      aside: {
        kicker: "New",
        title: "One list",
        way: ["Practice"],
        made: 0,
        here: 1,
      },
    },
  }
  const files = (
    p: ReturnType<typeof scenePictures>,
    turn: string
  ): unknown => {
    const shown = p.get(turn)
    return shown?.kind === "composition" ? shown.files : null
  }

  it("plays on the turn that starts it, then holds its last screen", () => {
    const shown = scenePictures([slot("t1"), slot("t2")], [walk])
    expect(files(shown, "t1")).toEqual([
      "pictures/study-01.png",
      "pictures/study-02.png",
    ])
    expect(files(shown, "t2")).toEqual(["pictures/study-02.png"])
  })

  it("holds with no tap landing again, and every tap made still marked", () => {
    const held = scenePictures([slot("t1"), slot("t2")], [walk]).get("t2")
    const variables = held?.kind === "composition" ? held.variables : {}
    expect(JSON.parse(String(variables["walk"]))).toMatchObject({ taps: [] })
    expect(JSON.parse(String(variables["aside"]))).toMatchObject({ at: [0] })
  })

  it("never marks, while it holds, a tap out of the part the line didn't name", () => {
    if (walk.picture.kind !== "walk") throw new Error("not a walk")
    const { picture } = walk
    const out = { label: "Study", atMs: 3_600, x: 1, y: 1 }
    const shown = scenePictures(
      [slot("t1", 4_000), slot("t2")],
      [
        {
          ...walk,
          picture: {
            ...picture,
            walk: { ...picture.walk, taps: [...picture.walk.taps, out] },
            aside: { ...picture.aside, way: ["Practice", "Study"], here: 2 },
          },
        },
      ]
    ).get("t2")
    const variables = shown?.kind === "composition" ? shown.variables : {}
    expect(JSON.parse(String(variables["aside"]))).toMatchObject({
      at: [0, null],
    })
  })

  it.each([
    [2, "Study", [0, 0, 1_600]],
    [1, "Back", [0, 1_600, null]],
    [0, "Study", [1_600, null, null]],
  ])(
    "marks a label named twice by the tap that is its own, after %d",
    (made, label, at) => {
      if (walk.picture.kind !== "walk") throw new Error("not a walk")
      const { picture } = walk
      const shown = scenePictures(
        [slot("t1", 4_000)],
        [
          {
            ...walk,
            picture: {
              ...picture,
              walk: {
                ...picture.walk,
                taps: [{ label, atMs: 1_600, x: 1, y: 1 }],
              },
              aside: {
                ...picture.aside,
                way: ["Study", "Back", "Study"],
                made,
                here: 1,
              },
            },
          },
        ]
      ).get("t1")
      const variables = shown?.kind === "composition" ? shown.variables : {}
      expect(JSON.parse(String(variables["aside"]))).toMatchObject({ at })
    }
  )

  it("marks the tap the part shows, not one with its label that got the app ready", () => {
    const taps = ["Settings", "Pair", "Back", "Settings", "Permissions"].map(
      (label) => ({ label })
    )
    expect(wayTaps(taps, ["Settings", "Permissions"])).toEqual([3, 4])
    expect(wayTaps(taps.slice(0, 4), ["Settings", "Permissions"])).toEqual([
      3,
      null,
    ])
    expect(wayTaps(taps, ["Permissions", "Settings"])).toEqual([4, null])
  })

  it.each([
    // The run-up made the whole way once: what comes after the part isn't made.
    [["Settings", "Permissions", "Back", "Back", "Settings", "Permissions"], 4],
    [["Settings", "Pair", "Back", "Settings", "Permissions"], 3],
  ])("counts a way made twice by the whole walk: %j", (labels, own) => {
    if (walk.picture.kind !== "walk") throw new Error("not a walk")
    const made = {
      ...walk.picture.walk,
      snips: [0, ...labels].map((label, i) => ({
        file: `snips/0${String(i)}.png`,
        label: String(label),
        atMs: i * 1_000,
      })),
      taps: labels.map((label, i) => ({
        label,
        atMs: i * 1_000 + 600,
        x: 1,
        y: 1,
      })),
      lengthMs: 8_000,
    }
    const way = ["Settings", "Permissions"]
    expect(wayIn(made, way, own, own + 1)).toEqual({ made: 0, here: 1 })
    expect(wayIn(made, way, own + 1, own + 2)).toEqual({ made: 1, here: 1 })
    expect(wayIn(made, way, 0, own)).toEqual({ made: 0, here: 0 })
    expect(wayIn(made, ["Permissions", "Study"], 0, 2)).toEqual({
      lost: "Study",
    })
  })

  it("marks a tap made before the part, and never one still to come", () => {
    if (walk.picture.kind !== "walk") throw new Error("not a walk")
    const aside = {
      ...walk.picture.aside,
      way: ["Studio", "Practice", "Study"],
      made: 1,
      here: 1,
    }
    const shown = scenePictures(
      [slot("t1", 4_000)],
      [{ ...walk, picture: { ...walk.picture, aside } }]
    ).get("t1")
    const variables = shown?.kind === "composition" ? shown.variables : {}
    expect(JSON.parse(String(variables["aside"]))).toMatchObject({
      at: [0, 1_600, null],
    })
  })

  it("says its words beside it with each tap's time, or keeps the foot where the frame is tall", () => {
    const wide = scenePictures([slot("t1", 4_000)], [walk]).get("t1")
    const tall = scenePictures([slot("t1")], [walk], {
      place: { foot: 0.35 },
    }).get("t1")
    expect(wide).toMatchObject({
      variables: {
        aside: JSON.stringify({
          kicker: "New",
          title: "One list",
          way: ["Practice"],
          at: [1_600],
        }),
      },
    })
    expect(tall).toMatchObject({ variables: { foot: 0.35 } })
    expect(tall).not.toHaveProperty("variables.aside")
  })
})
