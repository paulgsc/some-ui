import { HOST_CHARACTERS, SHOT_SIZE, SHOTS } from "@some-ui/styles/brand/host"
import type { HostCharacter, Shot } from "@some-ui/styles/brand/host"
import { describe, expect, it } from "vitest"

import {
  CAST_CORNERS,
  CAST_FRAMING_POLICY,
  castFraming,
  type FramedScene,
} from "@video-render/cast-framing"

const { punchInMs, holdMs } = CAST_FRAMING_POLICY
const SHORT = punchInMs + holdMs - 1
const LONG = punchInMs + holdMs

const talk = (
  speaker: HostCharacter | null,
  durationMs: number,
  asks = false
): FramedScene => ({ kind: "talk", speaker, asks, durationMs })
const SHOWS: FramedScene = { kind: "shows" }

const shotsOf = (scenes: ReadonlyArray<FramedScene>): ReadonlySet<Shot> =>
  new Set(
    castFraming(scenes).flatMap((f) =>
      HOST_CHARACTERS.flatMap((who) => f[who].map((x) => x.shot))
    )
  )

/**
 * HFR1 (#3994): an essay's cast is framed by what each scene asks for, so an
 * essay of talk and shown scenes takes every shot. #3839's script recorder
 * held each character at one corner shot for every scene (`castOf`: long
 * over a card or picture, medium otherwise), and so no close-up was ever drawn.
 */
describe("castFraming: the cast's shot follows the scene (HFR1, #3994)", () => {
  it("an essay of talk and shown scenes takes every shot in SHOTS", () => {
    const essay = [
      talk("mochi", SHORT),
      talk("tin-owlet", LONG),
      talk("mochi", SHORT, true),
      SHOWS,
      talk("tin-owlet", LONG),
      talk(null, SHORT),
    ]
    expect([...shotsOf(essay)].sort()).toEqual([...SHOTS].sort())
  })

  it("a scene that shows a card or picture yields: both long, in corner bubbles", () => {
    for (const before of [[], [talk("mochi", LONG)], [SHOWS]])
      for (const who of HOST_CHARACTERS) {
        const f = castFraming([...before, SHOWS]).at(-1)
        expect(f?.[who]).toEqual([
          {
            atMs: 0,
            shot: "long",
            placement: CAST_CORNERS[who],
            frame: "circle",
          },
        ])
      }
  })

  // The family: every talk scene, by who speaks, whether it asks, its
  // length, and how it opens (the essay's start, after a shown scene, after
  // talk).
  const openings: ReadonlyArray<readonly [string, ReadonlyArray<FramedScene>]> =
    [
      ["the essay's start", []],
      ["after a shown scene", [SHOWS]],
      ["after talk", [talk("mochi", SHORT)]],
    ]
  const size = (s: Shot): number => SHOT_SIZE[s]
  for (const [opening, before] of openings)
    for (const speaker of [...HOST_CHARACTERS, null])
      for (const asks of [false, true])
        for (const durationMs of [SHORT, LONG])
          it(`talk by ${String(speaker)}, ${asks ? "asking" : "telling"}, ${String(durationMs)} ms, ${opening}`, () => {
            const scene = talk(speaker, durationMs, asks)
            const f = castFraming([...before, scene]).at(-1)
            if (f === undefined) throw new Error("no framing")
            for (const who of HOST_CHARACTERS) {
              const steps = f[who]
              expect(steps[0]?.atMs).toBe(0)
              for (const [i, s] of steps.entries()) {
                expect(s.placement).toBe(CAST_CORNERS[who])
                expect(s.atMs).toBeLessThan(durationMs)
                if (i > 0) {
                  // A step comes later and is held at least `holdMs`.
                  const prev = steps[i - 1]
                  if (prev === undefined) throw new Error("no step")
                  expect(s.atMs).toBeGreaterThan(prev.atMs)
                  expect(durationMs - s.atMs).toBeGreaterThanOrEqual(holdMs)
                  if (who === speaker)
                    expect(size(s.shot)).toBeGreaterThan(size(prev.shot))
                }
              }
            }
            const listeners = HOST_CHARACTERS.filter((w) => w !== speaker)
            for (const who of listeners)
              for (const s of f[who]) expect(s.shot).toBe("long")
            if (speaker !== null) {
              // The listener steps aside exactly while the speaker is close.
              const spoken = f[speaker]
              for (const who of listeners)
                expect(f[who].map((s) => [s.atMs, s.opacity])).toEqual(
                  spoken.map((s) => [
                    s.atMs,
                    s.shot === "close-up" ? 0 : undefined,
                  ])
                )
            } else
              for (const who of HOST_CHARACTERS)
                expect(f[who].map((s) => s.opacity)).toEqual([undefined])
            if (speaker !== null) {
              const first = f[speaker][0]?.shot
              const wide =
                before.length === 0 || before.at(-1)?.kind === "shows"
              expect(first).toBe(wide ? "long" : asks ? "close-up" : "medium")
            }
            // The same scenes frame the same way.
            expect(castFraming([...before, scene])).toEqual(
              castFraming([...before, scene])
            )
          })
})
