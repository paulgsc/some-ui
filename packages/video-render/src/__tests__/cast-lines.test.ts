import { GENRES } from "@some-ui/styles/brand/genres"
import { describe, expect, it } from "vitest"

import {
  CAST_VOICES,
  castDuring,
  type CastVoice,
} from "@video-render/cast-lines"

describe("castDuring: the cast while a line is said", () => {
  // The family: every voice a line may be in, in every genre, asking or not.
  const family = GENRES.flatMap((genre) =>
    CAST_VOICES.flatMap((voice) =>
      [true, false].map((asking) => ({ genre, voice, asking }))
    )
  )

  it("covers Mochi for the owner's own take in sports, and never otherwise (HCV1, C1675)", () => {
    const covered = family.filter(
      ({ genre, voice, asking }) =>
        castDuring(voice, asking, genre)[0].cover !== undefined
    )
    expect(covered).toEqual(
      [true, false].map((asking) => ({
        genre: "playoff-delta",
        voice: "owner",
        asking,
      }))
    )
  })

  it("puts Mochi in the water for the owner's own take where there is no cover, and never otherwise (C2958)", () => {
    for (const { genre, voice, asking } of family)
      expect(castDuring(voice, asking, genre)[0].role).toBe(
        voice === "owner" && genre !== "playoff-delta" ? "diver" : undefined
      )
  })

  it("has only the one who says the line speak, and each feel what it does then", () => {
    const during = (voice: CastVoice, asking: boolean): ReadonlyArray<string> =>
      castDuring(voice, asking, "cards-essay").map(
        (c) => `${c.speaking ? "says" : "hears"}, ${c.emotion}`
      )
    // Mochi, then Tin Bird, telling and asking.
    expect(
      CAST_VOICES.map((v) => [v, ...during(v, false), ...during(v, true)])
    ).toEqual([
      [
        "owner",
        "says, neutral",
        "hears, curious",
        "says, question",
        "hears, curious",
      ],
      [
        "copy",
        "says, neutral",
        "hears, curious",
        "says, question",
        "hears, curious",
      ],
      [
        "agent",
        "hears, curious",
        "says, neutral",
        "hears, question",
        "says, curious",
      ],
      [
        "other",
        "hears, curious",
        "hears, taciturn",
        "hears, question",
        "hears, taciturn",
      ],
    ])
  })
})
