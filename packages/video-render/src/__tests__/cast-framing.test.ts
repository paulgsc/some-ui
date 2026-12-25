import {
  CAST_CORNERS,
  HOST_CHARACTERS,
  SHOT_SIZE,
  SHOTS,
} from "@some-ui/styles/brand/host"
import {
  castFramings,
  type CastFraming,
  type FramedScene,
} from "@video-render/cast-framing"
import { CAST_VOICES, SAID_BY } from "@video-render/cast-lines"
import type { CastReason } from "@video-render/cast-reason"
import { describe, expect, it } from "vitest"

const castFraming = (scene: FramedScene): CastFraming =>
  castFramings([scene], { points: true })[0] ?? {}

const AT = { x: 0.5, y: 0.6 }
const REASONS: ReadonlyArray<CastReason> = [
  { kind: "introduce" },
  { kind: "exchange" },
  { kind: "point", at: AT },
  { kind: "none" },
]

const each = (f: CastFraming): ReadonlyArray<string> =>
  HOST_CHARACTERS.filter((who) => f[who] !== undefined)

describe("castFraming: the cast's shot follows the scene's reason (HFR1, #3994)", () => {
  it("an essay with an introduction, an exchange and a point takes every shot in SHOTS", () => {
    const shots = REASONS.flatMap((reason) =>
      Object.values(castFraming({ reason, voice: "agent", shared: false })).map(
        (f) => f.shot
      )
    )
    expect([...new Set(shots)].sort()).toEqual([...SHOTS].sort())
  })

  for (const voice of CAST_VOICES)
    for (const shared of [false, true]) {
      const speaker = SAID_BY[voice]
      const framed = (reason: CastReason): CastFraming =>
        castFraming({ reason, voice, shared })

      it(`${voice}, ${shared ? "one area" : "own stages"}: the speaker is larger than the listener, out of its bubble, and the two are closer in an exchange`, () => {
        for (const kind of ["introduce", "exchange"] as const) {
          const f = framed({ kind })
          for (const who of HOST_CHARACTERS) {
            const own = f[who]
            if (own === undefined) continue
            const inner = who === "mochi" ? "bottom-right" : "bottom-left"
            expect(own.placement).toBe(
              kind === "exchange" && !shared ? inner : CAST_CORNERS[who]
            )
            expect(own.frame).toBe(who === speaker ? "none" : "circle")
            expect(own.shot === "long").toBe(who !== speaker)
          }
          if (speaker === null) expect(each(f)).toEqual([...HOST_CHARACTERS])
          else expect(each(f)).toContain(speaker)
        }
        // Introduced closer than in an exchange; only a shared area's close-up covers the other.
        if (speaker !== null) {
          const [near, far] = [
            framed({ kind: "introduce" }),
            framed({ kind: "exchange" }),
          ].map((f) => SHOT_SIZE[f[speaker]?.shot ?? "long"])
          expect(near).toBeGreaterThan(far ?? 0)
          expect(each(framed({ kind: "introduce" }))).toHaveLength(
            shared ? 1 : 2
          )
          expect(each(framed({ kind: "exchange" }))).toHaveLength(2)
        }
      })

      it(`${voice}, ${shared ? "one area" : "own stages"}: one character points, small, and none is there without a reason`, () => {
        const who = speaker
        expect(framed({ kind: "point", at: AT })).toEqual(
          who === null
            ? {}
            : {
                [who]: {
                  shot: "long",
                  placement: CAST_CORNERS[who],
                  frame: "none",
                  pointsAt: AT,
                },
              }
        )
        expect(framed({ kind: "none" })).toEqual({})
      })
    }

  it("points from the side nearer the place, and across from the last where it is in the middle", () => {
    const sides = (xs: ReadonlyArray<number>): ReadonlyArray<unknown> =>
      castFramings(
        xs.map((x) => ({
          reason: { kind: "point", at: { x, y: 0.9 } },
          voice: "agent",
          shared: false,
        })),
        { points: true }
      ).map((f) => f["tin-owlet"]?.placement)
    expect(sides([0.1, 0.9, 0.9, 0.5, 0.5, 0.5, 0.1])).toEqual([
      "bottom-left",
      "bottom-right",
      "bottom-right",
      "bottom-left",
      "bottom-right",
      "bottom-left",
      "bottom-left",
    ])
  })

  it("points from the other side only where the wing is hidden and more level there", () => {
    const side = (left: number, right: number): unknown =>
      castFramings(
        [
          {
            reason: { kind: "point", at: { x: 0.1, y: 0.5 } },
            voice: "agent",
            shared: false,
            tilts: { "bottom-left": left, "bottom-right": right },
          },
        ],
        { points: true }
      )[0]?.["tin-owlet"]?.placement
    expect([side(35, 0), side(60, 20), side(40, 50)]).toEqual([
      "bottom-left",
      "bottom-right",
      "bottom-left",
    ])
  })

  it("has nobody point in a cut the places aren't written for, and the rest as it was", () => {
    const scenes = REASONS.map((reason) => ({
      reason,
      voice: "agent" as const,
      shared: true,
    }))
    const [with_, without] = [true, false].map((points) =>
      castFramings(scenes, { points })
    )
    expect(without).toEqual(
      with_?.map((f, i) => (REASONS[i]?.kind === "point" ? {} : f))
    )
  })
})
