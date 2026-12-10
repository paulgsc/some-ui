import {
  assetName,
  backgroundOf,
  BACKGROUNDS_SCHEMA,
  parseBackgrounds,
} from "@video-render/backgrounds"
import type { Backgrounds } from "@video-render/backgrounds"
import { describe, expect, it } from "vitest"

const SCREENED = {
  shows: "the app's home",
  size: "1080x2250 portrait",
  personalData: "none: screened",
  episode: "an essay",
  screened: "every frame boundary spot-checked",
  from: "a screen recording",
}

const INDEX = {
  schema: BACKGROUNDS_SCHEMA,
  about: "Reusable backgrounds",
  folder: {
    path: "podcast/backgrounds",
    id: "folder-id-0123456789",
    promos: "promos-id-0123456789",
  },
  rules: ["A promo held over several turns continues."],
  updated: "2026-12-10",
  assets: [
    {
      ...SCREENED,
      file: "phone-clips/phone-home.mp4",
      id: "clip-id-0123456789",
      kind: "phone-clip",
      sourceRange_s: [16, 20],
      duration_s: 4,
    },
    {
      ...SCREENED,
      file: "promos/constellation.mp4",
      id: "promo-id-0123456789",
      kind: "promo",
      duration_s: 40,
      columns: { left: [[16, 20]] },
    },
    {
      file: "stills-apk-size/chart-history.png",
      id: "still-id-0123456789",
      kind: "still",
      shows: "a chart",
      size: "1920x1080",
      personalData: "none",
      episode: "an essay",
      drawnFrom: "measurements",
      reuse: "an essay on the same subject",
      content: { x: 90, y: 40, width: 1700, height: 980 },
    },
  ],
}

function index(): Backgrounds {
  const parsed = parseBackgrounds(INDEX)
  if (!parsed.ok) throw new Error(parsed.problems.join("\n"))
  return parsed.value
}

describe("the backgrounds index (#3827)", () => {
  it("reads every kind of asset, its folder's ids kept", () => {
    expect(index().assets.map(assetName)).toEqual([
      "phone-home",
      "constellation",
      "chart-history",
    ])
    expect(index().folder.promos).toBe("promos-id-0123456789")
  })

  it("names promo() a promo or a phone clip, and pic() a still", () => {
    const named = (kind: "promo" | "pic", name: string): string | null => {
      const found = backgroundOf(index(), { kind, name })
      return found.ok ? found.value.file : null
    }
    expect(named("promo", "constellation")).toBe("promos/constellation.mp4")
    expect(named("promo", "phone-home")).toBe("phone-clips/phone-home.mp4")
    expect(named("pic", "chart-history")).toBe(
      "stills-apk-size/chart-history.png"
    )
  })

  it("says why a name finds nothing", () => {
    expect(backgroundOf(index(), { kind: "pic", name: "nope" })).toEqual({
      ok: false,
      problems: ['pic("nope"): the backgrounds index has none'],
    })
    expect(
      backgroundOf(index(), { kind: "pic", name: "constellation" })
    ).toEqual({
      ok: false,
      problems: ['pic("constellation"): it is a promo, not a still'],
    })
  })

  it("refuses another schema, and two assets of one name", () => {
    const [clip] = INDEX.assets
    expect(
      parseBackgrounds({ ...INDEX, schema: "podcast.backgrounds/2" }).ok
    ).toBe(false)
    expect(
      parseBackgrounds({
        ...INDEX,
        assets: [...INDEX.assets, { ...clip, file: "other/phone-home.mp4" }],
      })
    ).toEqual({
      ok: false,
      problems: ["assets: phone-home: two assets have this name"],
    })
  })
})
