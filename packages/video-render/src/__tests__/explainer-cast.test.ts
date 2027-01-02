import { describe, expect, it } from "vitest"

import { ExplainerCastSchema, lettersOff } from "@video-render/explainer-cast"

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
  owner: unknown
): ReturnType<typeof ExplainerCastSchema.safeParse> =>
  ExplainerCastSchema.safeParse({
    schema: `podcast.cast/${String(n)}`,
    guide: GUIDE,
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

  it("refuses a seed tried twice", () => {
    expect(cast(2, { ...VOXCPM2, seeds: [7, 7] }).success).toBe(false)
  })

  it("refuses VoxCPM2 in a /1 cast", () => {
    expect(cast(1, VOXCPM2).success).toBe(false)
  })
})

describe("how far a take is from its line", () => {
  const off = (said: string, heard: string): number =>
    lettersOff(
      said,
      heard
        .split(" ")
        .filter((w) => w !== "")
        .map((text, i) => ({ text, startMs: i * 300, endMs: i * 300 + 200 }))
    )
  const LINE = "When home has the copy the phone can let its own go at last."

  it("is nothing for a take heard as written", () => {
    expect(off(LINE, LINE)).toBe(0)
  })

  it.each([
    [LINE, "When home had the copy the phone can let its own go at last"],
    ["Open the Leetype screen.", "Open the lead type screen"],
    ["Which phone?", "Which bone"],
  ])("puts a near miss of %j before a worse take", (said, near) => {
    const words = said.split(" ")
    for (const worse of [
      words.slice(0, -1).join(" "),
      words[0] ?? "",
      "",
      `${said} And then it went on`,
    ])
      expect(off(said, worse)).toBeGreaterThan(off(said, near))
    expect(off(said, near)).toBeGreaterThan(0)
  })
})
