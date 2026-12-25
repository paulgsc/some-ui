import { castFramings } from "@video-render/cast-framing"
import type { CastReason } from "@video-render/cast-reason"
import { castRhythm, RHYTHM_POLICY } from "@video-render/cast-rhythm"
import { describe, expect, it } from "vitest"

const NONE: CastReason = { kind: "none" }
const at = (x: number): CastReason => ({ kind: "point", at: { x, y: 0.9 } })

const said = (reasons: ReadonlyArray<CastReason>): ReadonlyArray<string> =>
  castRhythm(
    castFramings(
      reasons.map((reason) => ({ reason, voice: "agent", shared: false })),
      { points: true }
    ).map((framing, i) => ({ id: `t${String(i)}`, framing }))
  )

describe("castRhythm: how the characters' entrances add up (C2969)", () => {
  it("counts an entrance once however long they stay, and says nothing of a few alike", () => {
    expect(said([{ kind: "introduce" }, NONE, at(0.9), at(0.9), NONE])).toEqual(
      ["entrances: 2; lines with a character on screen: 3 of 5"]
    )
  })

  it("names a run of entrances that look the same, and not one that varies", () => {
    const alike = Array.from({ length: RHYTHM_POLICY.alikeFrom }, () => [
      at(0.9),
      NONE,
    ]).flat()
    expect(said(alike)).toEqual([
      "entrances: 4; lines with a character on screen: 4 of 8",
      "4 entrances in a row look the same, at t0, t2, t4, t6: tin-owlet long bottom-right",
    ])
    const varied = alike.map((r) => (r.kind === "point" ? at(0.5) : r))
    expect(said(varied)).toHaveLength(1)
  })
})
