/** @vitest-environment node */
/**
 * The host as a burn-in kind (HOST1, #3522): its params checked against the
 * cast's closed unions, drawn over the safe area wherever its beats place it,
 * and laid over another burn-in without a clash (C1485).
 */
import { boxesOf, frameAt, prepare, type Prepared } from "@burn-ins/lib/burn-in"
import { clashes } from "@burn-ins/lib/clash"
import {
  frameName,
  FRAMES,
  geometryOf,
  inside,
  LANDSCAPE,
  overlaps,
  type FrameSize,
} from "@burn-ins/lib/geometry"
import { hostBox, pointFrom, pointTilts } from "@burn-ins/lib/host"
import { SAMPLES, SIDELINE_HOSTS, STILL_SAMPLE_MS } from "@burn-ins/lib/samples"
import {
  CEREMONIES,
  EMOTIONS,
  HOST_CHARACTERS,
  PLACEMENTS,
  SHOTS,
  WING_SHOWN_TILT,
} from "@some-ui/styles/brand/host"
import { COVERS, ROLES } from "@some-ui/styles/brand/host-role"
import { castFramings } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

const beat = {
  atMs: 0,
  character: "tin-owlet",
  emotion: "neutral",
  shot: "long",
  placement: "bottom-right",
  speaking: false,
} as const

const ready = (params: unknown, frame: FrameSize = LANDSCAPE): Prepared => {
  const p = prepare({ kind: "host", design: "cast-v1", params }, frame)
  if (!p.ok) throw new Error(p.problems.join("; "))
  return p.value
}

const problems = (params: unknown): ReadonlyArray<string> => {
  const p = prepare({ kind: "host", design: "cast-v1", params }, LANDSCAPE)
  return p.ok ? [] : p.problems
}

const boxAt = (p: Prepared, t: number): ReturnType<typeof hostBox> => {
  const f = frameAt(p, t)
  if (f.kind !== "host") throw new Error(f.kind)
  return hostBox(f.frame)
}

describe("the host's params", () => {
  it.each(HOST_CHARACTERS)(
    "take every emotion and ceremony of %s, the schema held to the cast's lists",
    (character) => {
      for (const emotion of EMOTIONS[character]) {
        expect(
          problems({ seed: 1, beats: [{ ...beat, character, emotion }] }),
          emotion
        ).toEqual([])
      }
      const ceremonies: ReadonlyArray<string> = CEREMONIES[character]
      for (const animation of ceremonies) {
        expect(
          problems({
            seed: 1,
            beats: [{ ...beat, character, emotion: "happy", animation }],
          }),
          animation
        ).toEqual([])
      }
    }
  )

  it.each(HOST_CHARACTERS)(
    "take every role of %s, and refuse one it hasn't",
    (character) => {
      for (const role of ROLES[character]) {
        expect(
          problems({ seed: 1, beats: [{ ...beat, character, role }] }),
          role
        ).toEqual([])
      }
      expect(
        problems({ seed: 1, beats: [{ ...beat, character, role: "goalie" }] })
      ).toHaveLength(1)
    }
  )

  it("take every cover on Mochi with words' levels, and refuse one on Tin Bird (#3659)", () => {
    const words = [{ startMs: 0, endMs: 200, level: 0.4 }]
    for (const cover of COVERS)
      expect(
        problems({
          seed: 1,
          beats: [
            { ...beat, character: "mochi", speaking: true, words, cover },
          ],
        }),
        cover
      ).toEqual([])
    expect(
      problems({
        seed: 1,
        beats: [{ ...beat, character: "tin-owlet", cover: COVERS[0] }],
      })
    ).toHaveLength(1)
    for (const words of [undefined, [], [{ startMs: 0, endMs: 200 }]])
      expect(
        problems({
          seed: 1,
          beats: [{ ...beat, character: "mochi", words, cover: COVERS[0] }],
        }).join(" ")
      ).toMatch(/behind a cover names its words/)
  })

  it("take the sample: Mochi asks, Tin Bird answers", () => {
    expect(problems(SAMPLES.host)).toEqual([])
  })

  it("refuse a speaking beat that names no words (HOST5)", () => {
    expect(
      problems({ seed: 1, beats: [{ ...beat, speaking: true }] }).join(" ")
    ).toMatch(/a speaking beat names its words/)
    expect(
      problems({
        seed: 1,
        beats: [
          { ...beat, speaking: true, words: [{ startMs: 0, endMs: 200 }] },
        ],
      })
    ).toEqual([])
  })

  it("take a listener's heard words in order, and refuse them out of order (#3580)", () => {
    expect(
      problems({
        seed: 1,
        beats: [
          {
            ...beat,
            hears: [
              { startMs: 0, endMs: 200 },
              { startMs: 300, endMs: 500 },
            ],
          },
        ],
      })
    ).toEqual([])
    expect(
      problems({
        seed: 1,
        beats: [
          {
            ...beat,
            hears: [
              { startMs: 300, endMs: 500 },
              { startMs: 0, endMs: 200 },
            ],
          },
        ],
      }).join(" ")
    ).toMatch(/heard word/)
  })

  it("refuse an emotion that isn't the character's, a ceremony Tin Bird hasn't, and beats out of order", () => {
    expect(
      problems({ seed: 1, beats: [{ ...beat, emotion: "hesitation" }] })
    ).toHaveLength(1)
    expect(
      problems({
        seed: 1,
        beats: [{ ...beat, character: "mochi", emotion: "hesitation" }],
      })
    ).toEqual([])
    expect(
      problems({
        seed: 1,
        beats: [
          {
            ...beat,
            character: "mochi",
            emotion: "happy",
            animation: "nfl-celebration",
          },
        ],
      })
    ).toEqual([])
    expect(
      problems({
        seed: 1,
        beats: [
          {
            ...beat,
            character: "mochi",
            emotion: "happy",
            animation: "touchdown-dance",
          },
        ],
      })
    ).toHaveLength(1)
    expect(
      problems({
        seed: 1,
        beats: [{ ...beat, animation: "nfl-celebration" }],
      })
    ).toHaveLength(1)
    expect(
      problems({ seed: 1, beats: [{ ...beat, character: "tin-sparrow" }] })
    ).toHaveLength(1)
    expect(problems({ seed: 1, beats: [{ ...beat, atMs: 10 }, beat] })).toEqual(
      ["the host burn-in (cast-v1): beats: the beats start in order"]
    )
    expect(problems({ seed: 1, beats: [] })).toHaveLength(1)
  })
})

describe.each(FRAMES.map((frame) => ({ frame, name: frameName(frame) })))(
  "the host in $name",
  ({ frame }) => {
    const g = geometryOf(frame)

    it("stays inside the safe area at every shot and placement", () => {
      for (const shot of SHOTS) {
        for (const placement of PLACEMENTS) {
          const p = ready(
            { seed: 3, beats: [{ ...beat, shot, placement }] },
            frame
          )
          for (const box of boxAt(p, 0)) {
            expect(inside(box, g.safeArea), `${shot} ${placement}`).toBe(true)
          }
        }
      }
    })

    it("never covers the captions, at any shot and placement (HOST5)", () => {
      for (const shot of SHOTS) {
        for (const placement of PLACEMENTS) {
          const p = ready(
            { seed: 3, beats: [{ ...beat, shot, placement }] },
            frame
          )
          for (const box of boxAt(p, 0)) {
            expect(
              overlaps(box, g.regions["lower-third"]),
              `${shot} ${placement}`
            ).toBe(false)
          }
        }
      }
    })

    it("claims no region, so it covers a card without a clash (C1485)", () => {
      const p = ready(SAMPLES.host, frame)
      for (let t = 0; t <= STILL_SAMPLE_MS; t += 250) {
        expect(boxesOf(frameAt(p, t))).toEqual([])
      }
      const close = ready(
        {
          seed: 3,
          beats: [{ ...beat, shot: "close-up", placement: "center" }],
        },
        frame
      )
      expect(boxAt(close, 0).some((box) => overlaps(box, g.regions.body))).toBe(
        true
      )
      expect(
        clashes(
          [
            {
              kind: "rule",
              design: "rule-v1",
              params: SAMPLES.rule,
              startFrame: 0,
              frames: 60,
            },
            {
              kind: "host",
              design: "cast-v1",
              params: SAMPLES.host,
              startFrame: 0,
              frames: 60,
            },
          ],
          30,
          frame
        )
      ).toEqual([])
    })

    it("draws the same frame for the same moment", () => {
      const p = ready(SAMPLES.host, frame)
      for (let t = 0; t <= STILL_SAMPLE_MS; t += 333) {
        expect(frameAt(p, t)).toEqual(frameAt(ready(SAMPLES.host, frame), t))
      }
    })
  }
)

describe("the cast on the sideline (PDIP2)", () => {
  it.each([
    { sample: 0, character: "mochi", stage: "stage-left" },
    { sample: 1, character: "tin-owlet", stage: "stage-right" },
  ] as const)(
    "keeps $character to its own sideline, and claims it",
    ({ sample, stage }) => {
      const g = geometryOf(LANDSCAPE, "sideline-talk")
      if (g.layout !== "sideline-talk") throw new Error("not the talk layout")
      const params = SIDELINE_HOSTS[sample]
      const p = prepare(
        { kind: "host", design: "cast-v1", params },
        LANDSCAPE,
        "sideline-talk"
      )
      if (!p.ok) throw new Error(p.problems.join("; "))
      let seen = 0
      for (let t = 0; t <= STILL_SAMPLE_MS; t += 100) {
        const f = frameAt(p.value, t)
        for (const box of boxesOf(f)) {
          seen += 1
          expect(inside(box, g.regions[stage]), `${t} ms`).toBe(true)
        }
      }
      expect(seen).toBeGreaterThan(0)
    }
  )

  it("still floats in the cards layout, claiming nothing (C1485)", () => {
    const p = prepare(
      { kind: "host", design: "cast-v1", params: SAMPLES.host },
      LANDSCAPE
    )
    if (!p.ok) throw new Error(p.problems.join("; "))
    expect(boxesOf(frameAt(p.value, 1000))).toEqual([])
  })
})

describe("where a character points (C2967)", () => {
  it.each(["cards", "cast-cards"] as const)(
    "is the side and height the place is at from it, in %s, and never past its area",
    (layout) => {
      const at = (x: number, y: number): ReturnType<typeof pointFrom> =>
        pointFrom({ x, y }, layout)
      expect(at(0.2, 0.5).x).toBeLessThan(at(0.8, 0.5).x)
      expect(at(0.5, 0.4).y).toBeLessThan(at(0.5, 0.6).y)
      expect(at(0, 0)).toEqual({ x: 0, y: 0 })
      expect(at(1, 1)).toEqual({ x: 1, y: 1 })
      expect(at(0.5, 0.5).x).toBeCloseTo(0.5)
    }
  )
})

describe("the side a character points from (C2969)", () => {
  it.each(["cards", "cast-cards"] as const)(
    "shows the wing over every place in the frame it can be seen pointing at, in %s, whichever side the last was from",
    (layout) => {
      const hidden: Array<string> = []
      for (const before of [0.1, 0.9])
        for (let x = 0; x <= 20; x++)
          for (let y = 0; y <= 20; y++) {
            const at = { x: x / 20, y: y / 20 }
            const tilts = pointTilts(at, layout)
            const framed = castFramings(
              [{ x: before, y: 0.6 }, at].map((place) => ({
                reason: { kind: "point", at: place },
                voice: "agent",
                shared: false,
                tilts: pointTilts(place, layout),
              })),
              { points: true }
            )[1]
            const side = framed?.["tin-owlet"]?.placement
            const drawn =
              side === "bottom-left" || side === "bottom-right"
                ? tilts[side]
                : 90
            const best = Math.min(tilts["bottom-left"], tilts["bottom-right"])
            if (drawn > Math.max(WING_SHOWN_TILT, best))
              hidden.push(JSON.stringify(at))
          }
      expect(hidden).toEqual([])
    }
  )
})

describe("the key phrase (C2966)", () => {
  const key = (
    params: object,
    frame: FrameSize = LANDSCAPE
  ): ReturnType<typeof prepare> =>
    prepare({ kind: "card", design: "key-v1", params }, frame)

  it.each(FRAMES)(
    "is in the middle of the screen, inside the body, as large as it fits, in %o",
    (frame) => {
      const { body } = geometryOf(frame).regions
      const sizes = ["Start here", "Healthy is not the same as working"].map(
        (headline) => {
          const p = key({ headline }, frame)
          if (!p.ok || p.value.kind !== "card") throw new Error("not drawn")
          const { blocks } = p.value.frame
          for (const { box } of blocks) {
            expect(inside(box, body)).toBe(true)
            expect(box.x + box.width / 2).toBeCloseTo(frame.width / 2)
          }
          expect(blocks.flatMap((b) => b.rows).join(" ")).toBe(headline)
          const top = blocks[0]?.box.y ?? 0
          const last = blocks.at(-1)?.box
          const foot = (last?.y ?? 0) + (last?.height ?? 0)
          expect((top + foot) / 2).toBeCloseTo(frame.height / 2)
          return blocks[0]?.style.sizePx ?? 0
        }
      )
      expect(sizes[0]).toBeGreaterThanOrEqual(sizes[1] ?? 0)
    }
  )

  it("is refused when it says nothing, holds a clip's place or doesn't fit", () => {
    expect(key({}).ok).toBe(false)
    expect(key({ headline: "Start", slot: true }).ok).toBe(false)
    expect(key({ headline: "word ".repeat(80) }).ok).toBe(false)
  })
})
