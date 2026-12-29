/** @vitest-environment node */
import {
  boxesOf,
  DESIGNS,
  frameAt,
  KINDS,
  layoutsOfKind,
  prepare,
  regionsOfKind,
  runtimeMs,
  type Kind,
  type Prepared,
} from "@burn-ins/lib/burn-in"
import { captionSpace } from "@burn-ins/lib/captions/space"
import {
  frameName,
  frameProblem,
  FRAMES,
  geometryOf,
  inside,
  LANDSCAPE,
  layoutProblem,
  LAYOUTS,
  layoutsOf,
  overlaps,
  PORTRAIT,
  type Box,
  type FrameSize,
  type Layout,
} from "@burn-ins/lib/geometry"
import { samplesOf, STILL_SAMPLE_MS } from "@burn-ins/lib/samples"
import { CUT_FRAMES, CUT_LAYOUTS, CUTS } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

const ready = (
  kind: Kind,
  design: string,
  params: unknown,
  frame: FrameSize
): Prepared => {
  const p = prepare({ kind, design, params }, frame)
  if (!p.ok) throw new Error(p.problems.join("; "))
  return p.value
}

/** Every 50 ms of a sample. */
const times = (p: Prepared): ReadonlyArray<number> => {
  const total = runtimeMs(p) ?? STILL_SAMPLE_MS
  return Array.from({ length: Math.ceil(total / 50) + 1 }, (_, i) => i * 50)
}

/** Every sample of every kind drawn in `layout`, in every design, as prepared for `frame`. */
const every = (
  frame: FrameSize,
  layout: Layout = "cards"
): ReadonlyArray<{
  kind: Kind
  design: string
  sample: number
  p: ReturnType<typeof prepare>
}> =>
  KINDS.filter((kind) => layoutsOfKind(kind).includes(layout)).flatMap((kind) =>
    DESIGNS[kind].flatMap((design) =>
      samplesOf(kind).map((params, sample) => ({
        kind,
        design,
        sample,
        p: prepare({ kind, design, params }, frame, layout),
      }))
    )
  )

/** The regions two kinds both name in one layout. */
const shared = (a: Kind, b: Kind): ReadonlyArray<string> =>
  LAYOUTS.flatMap((l) =>
    regionsOfKind(a, l).filter((r) => regionsOfKind(b, l).includes(r))
  )

/** Every frame in every layout it is drawn in. */
const FRAME_LAYOUTS = FRAMES.flatMap((frame) =>
  layoutsOf(frame).map((layout) => ({
    frame,
    layout,
    name: `${frameName(frame)} ${layout}`,
  }))
)

describe("the frames burn-ins are drawn for", () => {
  it("are the 9:16 short and the 16:9 video", () => {
    expect(FRAMES.map(frameName)).toEqual(["1080x1920", "1920x1080"])
  })

  it("keep the short's geometry exactly as every short so far drew it", () => {
    expect(geometryOf(PORTRAIT)).toEqual({
      frame: { width: 1080, height: 1920 },
      layout: "cards",
      safeArea: { x: 65, y: 154, width: 853, height: 1382 },
      regions: {
        header: { x: 54, y: 40, width: 972, height: 210 },
        body: { x: 54, y: 250, width: 972, height: 1000 },
        "lower-third": { x: 65, y: 1250, width: 853, height: 286 },
        gutter: { x: 6, y: 250, width: 42, height: 1000 },
        foot: { x: 65, y: 1536, width: 853, height: 384 },
      },
      typeScale: 1,
    })
  })

  it("keep the 16:9 video's controls clear: 8% at the top, 12% at the foot, 5% each side", () => {
    expect(geometryOf(LANDSCAPE)).toEqual({
      frame: { width: 1920, height: 1080 },
      layout: "cards",
      safeArea: { x: 96, y: 86, width: 1728, height: 864 },
      regions: {
        header: { x: 96, y: 40, width: 1728, height: 210 },
        body: { x: 96, y: 250, width: 1728, height: 450 },
        "lower-third": { x: 96, y: 700, width: 1728, height: 250 },
        gutter: { x: 48, y: 250, width: 42, height: 450 },
        foot: { x: 96, y: 950, width: 1728, height: 130 },
      },
      typeScale: 1,
    })
  })

  it.each([
    { width: 1280, height: 720 },
    { width: 1920, height: 1920 },
  ])("refuse any other frame, naming it ($width x $height)", (frame) => {
    const why = `burn-ins are drawn for 1080x1920 or 1920x1080, not ${frameName(frame)}`
    expect(frameProblem(frame)).toBe(why)
    expect(() => geometryOf(frame)).toThrow(why)
  })
})

describe("the layouts a frame is drawn in", () => {
  it("are the cards layout in the short, and the cards, three sideline layouts, the Ember stage, beside a phone and a card a character points at in the 16:9 video", () => {
    expect(layoutsOf(PORTRAIT)).toEqual(["cards"])
    expect(layoutsOf(LANDSCAPE)).toEqual([
      "cards",
      "sideline-talk",
      "sideline-card",
      "sideline-moment",
      "ember",
      "beside",
      "cast-cards",
    ])
  })

  it("hold every layout the renderer's cuts draw a scene in (PDG2 d1)", () => {
    expect(CUT_FRAMES).toEqual({ portrait: PORTRAIT, landscape: LANDSCAPE })
    for (const cut of CUTS)
      for (const layout of Object.values(CUT_LAYOUTS[cut]))
        expect(layoutsOf(CUT_FRAMES[cut])).toContain(layout)
  })

  it("refuse a sideline layout in the short, naming the frame it is drawn in", () => {
    const why = "the sideline-talk layout is drawn in 1920x1080, not 1080x1920"
    expect(layoutProblem(PORTRAIT, "sideline-talk")).toBe(why)
    expect(() => geometryOf(PORTRAIT, "sideline-talk")).toThrow(why)
  })

  it("place the sideline where the reference essay put it, inside the safe area but for the title bar's ground and the close-up", () => {
    const regionsIn = (layout: Layout): Readonly<Record<string, Box>> =>
      geometryOf(LANDSCAPE, layout).regions
    const titleBar = { x: 0, y: 0, width: 1920, height: 86 }
    const stageRight = { x: 1248, y: 96, width: 576, height: 520 }
    const disclosure = { x: 96, y: 616, width: 1728, height: 120 }
    const captions = { x: 96, y: 736, width: 1728, height: 214 }
    const foot = { x: 96, y: 950, width: 1728, height: 130 }
    expect(regionsIn("sideline-talk")).toEqual({
      "title-bar": titleBar,
      "stage-left": { x: 96, y: 96, width: 576, height: 520 },
      board: { x: 672, y: 96, width: 576, height: 324 },
      stands: { x: 672, y: 420, width: 576, height: 196 },
      "stage-right": stageRight,
      disclosure,
      captions,
      foot,
    })
    expect(regionsIn("sideline-card")).toEqual({
      "title-bar": titleBar,
      panel: { x: 96, y: 96, width: 1152, height: 520 },
      "stage-right": stageRight,
      disclosure,
      captions,
      foot,
    })
    expect(regionsIn("sideline-moment")).toEqual({
      "title-bar": titleBar,
      "close-up": { x: 96, y: 86, width: 1728, height: 994 },
    })
  })

  it("give the close-up the board at 90% of the frame's width, 16:9", () => {
    const g = geometryOf(LANDSCAPE, "sideline-moment")
    if (g.layout !== "sideline-moment") throw new Error("not the moment")
    const width = 0.9 * g.frame.width
    expect(g.regions["close-up"].width).toBe(width)
    expect(g.regions["close-up"].height).toBeGreaterThanOrEqual(
      (width * 9) / 16
    )
  })

  // The family's rule: `clash.ts` compares burn-ins by the names of the
  // regions they draw in, each read in its own scene's layout, and a burn-in
  // over the whole video is read in every scene's. Names compare places only
  // while a name keeps one box in every layout of the frame.
  it.each(FRAMES.map((frame) => ({ frame, name: frameName(frame) })))(
    "keep each region's name to one box in every layout of $name",
    ({ frame }) => {
      const boxes = new Map<string, Box>()
      for (const layout of layoutsOf(frame)) {
        for (const [region, box] of Object.entries(
          geometryOf(frame, layout).regions
        )) {
          const seen = boxes.get(region)
          if (seen === undefined) boxes.set(region, box)
          else expect(box, `${region} in ${layout}`).toEqual(seen)
        }
      }
    }
  )

  it("let the title bar span a conversation essay: it is drawn in every sideline layout", () => {
    expect(layoutsOfKind("title-bar")).toEqual([
      "sideline-talk",
      "sideline-card",
      "sideline-moment",
    ])
  })
})

describe("the regions each kind draws in", () => {
  it("shares a region only between a scene's headline and its card, one or the other, the authorship mark's bare cards, a game card or a status badge in the body, and a full card (terminal, cheat sheet, legend, rule, flow, bars, stat pair, scatter, quiz) in both", () => {
    const sharing = KINDS.flatMap((a, i) =>
      KINDS.slice(i + 1).flatMap((b) =>
        shared(a, b).length > 0 ? [[a, b]] : []
      )
    )
    expect(sharing).toEqual([
      ["headline", "card"],
      ["headline", "authorship"],
      ["headline", "terminal"],
      ["headline", "cheat-sheet"],
      ["headline", "legend"],
      ["headline", "rule"],
      ["headline", "flow"],
      ["headline", "bars"],
      ["headline", "stat-pair"],
      ["headline", "scatter"],
      ["headline", "quiz"],
      ["card", "authorship"],
      ["card", "game-card"],
      ["card", "status-badge"],
      ["card", "terminal"],
      ["card", "cheat-sheet"],
      ["card", "legend"],
      ["card", "rule"],
      ["card", "flow"],
      ["card", "bars"],
      ["card", "stat-pair"],
      ["card", "scatter"],
      ["card", "quiz"],
      ["authorship", "game-card"],
      ["authorship", "status-badge"],
      ["authorship", "terminal"],
      ["authorship", "cheat-sheet"],
      ["authorship", "legend"],
      ["authorship", "rule"],
      ["authorship", "flow"],
      ["authorship", "bars"],
      ["authorship", "stat-pair"],
      ["authorship", "scatter"],
      ["authorship", "quiz"],
      ["game-card", "status-badge"],
      ["game-card", "terminal"],
      ["game-card", "cheat-sheet"],
      ["game-card", "legend"],
      ["game-card", "rule"],
      ["game-card", "flow"],
      ["game-card", "bars"],
      ["game-card", "stat-pair"],
      ["game-card", "scatter"],
      ["game-card", "quiz"],
      ["status-badge", "terminal"],
      ["status-badge", "cheat-sheet"],
      ["status-badge", "legend"],
      ["status-badge", "rule"],
      ["status-badge", "flow"],
      ["status-badge", "bars"],
      ["status-badge", "stat-pair"],
      ["status-badge", "scatter"],
      ["status-badge", "quiz"],
      ["terminal", "cheat-sheet"],
      ["terminal", "legend"],
      ["terminal", "rule"],
      ["terminal", "flow"],
      ["terminal", "bars"],
      ["terminal", "stat-pair"],
      ["terminal", "scatter"],
      ["terminal", "quiz"],
      ["cheat-sheet", "legend"],
      ["cheat-sheet", "rule"],
      ["cheat-sheet", "flow"],
      ["cheat-sheet", "bars"],
      ["cheat-sheet", "stat-pair"],
      ["cheat-sheet", "scatter"],
      ["cheat-sheet", "quiz"],
      ["legend", "rule"],
      ["legend", "flow"],
      ["legend", "bars"],
      ["legend", "stat-pair"],
      ["legend", "scatter"],
      ["legend", "quiz"],
      ["rule", "flow"],
      ["rule", "bars"],
      ["rule", "stat-pair"],
      ["rule", "scatter"],
      ["rule", "quiz"],
      ["flow", "bars"],
      ["flow", "stat-pair"],
      ["flow", "scatter"],
      ["flow", "quiz"],
      ["bars", "stat-pair"],
      ["bars", "scatter"],
      ["bars", "quiz"],
      ["stat-pair", "scatter"],
      ["stat-pair", "quiz"],
      ["scatter", "quiz"],
    ])
  })
})

describe.each(FRAME_LAYOUTS)(
  "where burn-ins sit in $name",
  ({ frame, layout }) => {
    const g = geometryOf(frame, layout)

    it("never puts two regions over each other, or a region off the frame", () => {
      const regions = Object.entries(g.regions)
      const whole = { x: 0, y: 0, ...g.frame }
      for (const [i, [a, boxA]] of regions.entries()) {
        expect(inside(boxA, whole), a).toBe(true)
        for (const [b, boxB] of regions.slice(i + 1)) {
          expect(overlaps(boxA, boxB), `${a} and ${b}`).toBe(false)
        }
      }
    })

    it("keeps the band captions sit in inside the safe area", () => {
      const band =
        g.layout === "cards"
          ? g.regions["lower-third"]
          : g.layout === "sideline-moment" || g.layout === "ember"
            ? null
            : g.layout === "beside"
              ? g.regions["beside-captions"]
              : g.layout === "cast-cards"
                ? g.regions["cast-captions"]
                : g.regions.captions
      if (band !== null) expect(inside(band, g.safeArea)).toBe(true)
    })

    it("draws each kind in exactly the layouts it names", () => {
      for (const kind of KINDS) {
        const p = prepare(
          { kind, design: DESIGNS[kind][0], params: samplesOf(kind)[0] },
          frame,
          layout
        )
        const named = layoutsOfKind(kind).includes(layout)
        if (named) continue
        expect(p.ok, `${kind} in ${layout}`).toBe(false)
        if (!p.ok) expect(p.problems.join(), kind).toMatch(`not ${layout}`)
      }
    })

    it("keeps every kind inside its regions at every moment of its sample", () => {
      const byName: Readonly<Record<string, Box>> = g.regions
      for (const { kind, design, p } of every(frame, layout)) {
        if (!p.ok) continue
        const regions = regionsOfKind(kind, layout).flatMap((r) => {
          const box = byName[r]
          return box === undefined ? [] : [box]
        })
        for (const t of times(p.value)) {
          for (const box of boxesOf(frameAt(p.value, t))) {
            expect(
              regions.some((r) => inside(box, r)),
              `${kind} (${design}) at ${t} ms: ${JSON.stringify(box)}`
            ).toBe(true)
          }
        }
      }
    })

    it("keeps a full hall's bubbles in the sidebar as they rise and fade", () => {
      if (g.layout !== "ember") return
      const retention = Array.from({ length: 90 }, (_, i) => 1 - i * 0.008)
      const p = prepare(
        {
          kind: "reaction",
          design: "auditorium-v1",
          params: { fromMs: 0, stepMs: 1000, retention, house: 300 },
        },
        frame,
        layout
      )
      expect(p.ok).toBe(true)
      if (!p.ok) return
      const sidebar = g.regions.sidebar
      // Every 50 ms over 40 s: a bubble rises over seconds, so no box can
      // leave the sidebar between two samples. Misses are collected and
      // asserted once: an expect per box made this test run past the
      // timeout on CI (#4086).
      const outside: Array<string> = []
      for (let t = 0; t < 40_000; t += 50)
        for (const box of boxesOf(frameAt(p.value, t)))
          if (!inside(box, sidebar))
            outside.push(`${t} ms: ${JSON.stringify(box)}`)
      expect(outside).toEqual([])
    })

    it("keeps the preview mark in the band a stage leaves for captions", () => {
      if (layout !== "cards") return
      const p = ready("preview-mark", "plate-v1", {}, frame)
      const boxes = boxesOf(frameAt(p, 0))
      expect(boxes.length).toBeGreaterThan(0)
      for (const box of boxes) {
        expect(box.y).toBeGreaterThanOrEqual(
          g.frame.height - captionSpace(g.frame)
        )
      }
    })

    it("keeps the authorship mark to the gutter between its intro and its end card", () => {
      if (g.layout !== "cards") return
      const p = ready(
        "authorship",
        "cells-v1",
        samplesOf("authorship")[0],
        frame
      )
      for (const t of times(p)) {
        const f = frameAt(p, t)
        if (f.kind !== "authorship" || f.frame.part !== "mark") continue
        for (const box of boxesOf(f)) {
          expect(inside(box, g.regions.gutter), `${t} ms`).toBe(true)
        }
      }
    })
  }
)

describe("what doesn't fit", () => {
  it("refuses words that are only spaces, by name, rather than drawing an empty plate", () => {
    const p = prepare(
      {
        kind: "disclosure",
        design: "lower-third-v1",
        params: { lines: [{ text: "   ", tone: "owner" }] },
      },
      LANDSCAPE,
      "sideline-talk"
    )
    expect(p.ok).toBe(false)
  })

  it("is, on the sideline, the host's sample of both characters, each refused with the reason, and Mochi under a card's panel", () => {
    const refused = (layout: Layout): ReadonlyArray<unknown> =>
      every(LANDSCAPE, layout).flatMap(({ kind, sample, p }) =>
        p.ok ? [] : [[kind, sample, p.problems]]
      )
    const both = [
      "host",
      0,
      [
        "the host burn-in (cast-v1): on a stage a host is one character, on its own side",
      ],
    ]
    // The exit queue is the Ember stage's design of the reaction, not a talk scene's.
    expect(refused("sideline-talk")).toEqual([
      both,
      [
        "reaction",
        0,
        [
          "the reaction burn-in (exit-queue-v1): exit-queue-v1 is drawn on the Ember stage",
        ],
      ],
      [
        "reaction",
        0,
        [
          "the reaction burn-in (auditorium-v1): auditorium-v1 is drawn on the Ember stage",
        ],
      ],
    ])
    expect(refused("sideline-card")).toEqual([
      both,
      [
        "host",
        1,
        [
          "the host burn-in (cast-v1): the card's panel covers the left sideline, where mochi stands",
        ],
      ],
    ])
    expect(refused("sideline-moment")).toEqual([])
  })

  // C2967: a character who points at a card covers none of it.
  it("stands a character at either end of the captions under a card, clear of the card and the other", () => {
    const layout = "cast-cards"
    const g = geometryOf(LANDSCAPE, layout)
    const beat = { atMs: 0, shot: "long", emotion: "neutral" }
    const host = (
      character: string,
      more: object
    ): ReturnType<typeof prepare> =>
      prepare(
        {
          kind: "host",
          design: "cast-v1",
          params: {
            seed: 1,
            beats: [{ ...beat, character, speaking: false, ...more }],
          },
        },
        LANDSCAPE,
        layout
      )
    const corners = { mochi: "bottom-left", "tin-owlet": "bottom-right" }
    const regions: ReadonlyArray<readonly [string, Box]> = Object.entries(
      g.regions
    )
    const stood = Object.entries(corners).map(([character, placement]) => {
      const p = host(character, { placement })
      if (!p.ok) throw new Error(p.problems.join("; "))
      const [box] = boxesOf(frameAt(p.value, 1000))
      if (box === undefined) throw new Error("no host")
      return regions.filter(([, r]) => overlaps(box, r)).map(([name]) => name)
    })
    expect(stood).toEqual([["cast-left"], ["cast-right"]])
    for (const more of [
      { placement: "top-left" },
      { placement: "bottom-left", shot: "medium" },
    ])
      expect(host("mochi", more).ok).toBe(false)
  })

  it("is nothing in the short: every sample draws", () => {
    expect(every(PORTRAIT).filter(({ p }) => !p.ok)).toEqual([])
  })

  it("is, in the 16:9 video's shorter body, the card with a note and the chain and path game cards, each refused with the reason", () => {
    expect(
      every(LANDSCAPE).flatMap(({ kind, sample, p }) =>
        p.ok ? [] : [[kind, sample, p.problems]]
      )
    ).toEqual([
      ["card", 0, ["the card burn-in (v1): the note doesn't fit"]],
      [
        "game-card",
        3,
        ["the game-card burn-in (gridiron-v1): the chain doesn't fit"],
      ],
      [
        "game-card",
        4,
        ["the game-card burn-in (gridiron-v1): the path doesn't fit"],
      ],
    ])
  })
})
