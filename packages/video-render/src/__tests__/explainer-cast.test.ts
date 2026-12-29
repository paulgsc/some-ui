import { describe, expect, it } from "vitest"

import {
  ExplainerCastSchema,
  partings,
  takeLaid,
} from "@video-render/explainer-cast"
import type { HeardWord } from "@video-render/heard"

const GUIDE = { engine: "chatterbox", voice: "stock" }
const SPAN = { driveId: "stand-in", startSeconds: 0, seconds: 12 }
const VOXCPM2 = {
  engine: "voxcpm2",
  reference: { ...SPAN, words: "A stand-in clip says these words." },
  seeds: [3, 1],
  guidance: 2,
  steps: 10,
}
const cast = (
  n: 1 | 2,
  owner: unknown,
  guide: unknown = GUIDE
): ReturnType<typeof ExplainerCastSchema.safeParse> =>
  ExplainerCastSchema.safeParse({
    schema: `podcast.cast/${String(n)}`,
    guide,
    owner,
  })

describe("the cast file", () => {
  it("reads the casts written before it, whose owner is Chatterbox's", () => {
    // The first cast also names its take, which nothing reads.
    const read = cast(1, {
      engine: "chatterbox",
      reference: { ...SPAN, name: "stand-in.m4a" },
    })
    expect(read.data?.owner).toEqual({ engine: "chatterbox", reference: SPAN })
  })

  it("reads each engine's own case, its seeds in the order written", () => {
    expect(cast(2, VOXCPM2).data?.owner).toEqual(VOXCPM2)
    expect(cast(2, { engine: "chatterbox", reference: SPAN }).success).toBe(
      true
    )
  })

  it.each([
    ["an engine nobody wired", { ...VOXCPM2, engine: "another" }],
    ["a clip with no words", { ...VOXCPM2, reference: SPAN }],
    ["no seed to try", { ...VOXCPM2, seeds: [] }],
    ["a seed tried twice", { ...VOXCPM2, seeds: [7, 7] }],
  ])("refuses %s", (_, owner) => {
    expect(cast(2, owner).success).toBe(false)
  })

  it("refuses VoxCPM2 in a /1 cast, and any guide but the stock voice", () => {
    expect(cast(1, VOXCPM2).success).toBe(false)
    expect(cast(2, VOXCPM2, { ...GUIDE, voice: "owner" }).success).toBe(false)
  })
})

describe("the take that is laid", () => {
  const heard = (text: string): ReadonlyArray<HeardWord> =>
    text.split(" ").map((word, i) => ({
      text: word,
      startMs: i * 300,
      endMs: i * 300 + 200,
    }))

  it("counts words added as well as words missed", () => {
    const said = "Home has the copy."
    expect(partings(said, heard("Home has the copy."))).toBe(0)
    expect(partings(said, heard("But it home has the copy."))).toBe(1)
    expect(partings(said, heard("Home has the"))).toBe(1)
  })

  it("is the closest to the line, the earliest where two tie", () => {
    expect(takeLaid([2, 0])).toBe(1)
    expect(takeLaid([2, 1, 1])).toBe(1)
    expect(takeLaid([3])).toBe(0)
    expect(takeLaid([])).toBeNull()
  })
})
