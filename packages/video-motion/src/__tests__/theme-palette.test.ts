/**
 * A promo or walkthrough in one of the app's themes (C1925): its palette is
 * that theme's own colours, and a walk's app opens in it.
 */
import { THEME_STORAGE_KEY } from "@some-ui/styles/theme/registry"
import { MOCHI_NIGHT } from "@some-ui/styles/theme/video-palette"
import { PaletteSchema } from "@video-motion/promo"
import {
  themePalette,
  themeScript,
  walkLook,
} from "@video-motion/theme-palette"
import { describe, expect, it } from "vitest"

describe("themePalette", () => {
  it("draws Mochi Night on its own ground, ink and honey", () => {
    const night = themePalette("mochi-night")
    expect(PaletteSchema.parse(night)).toEqual(night)
    expect(night).toEqual({
      ground: MOCHI_NIGHT.background,
      ink: MOCHI_NIGHT.ink,
      accent: MOCHI_NIGHT.honey,
      accentInk: night.accentInk,
    })
    expect(night.accentInk).not.toBe(night.accent)
  })

  it("draws Mochi on its light cream ground, a light walk's", () => {
    // Mochi's --background, --foreground, --primary and --primary-foreground.
    expect(PaletteSchema.parse(themePalette("mochi"))).toEqual({
      ground: "#fff5e7",
      ink: "#482e20",
      accent: "#5b3929",
      accentInk: "#fff5e8",
    })
    expect(walkLook("mochi").scheme).toBe("light")
  })
})

describe("walkLook", () => {
  it("shows a walk in the theme's own light or dark, with the app opened in it", () => {
    expect(walkLook("mochi-night")).toEqual({
      scheme: "dark",
      init: [themeScript("mochi-night")],
    })
    expect(walkLook("mochi").scheme).toBe("light")
  })
})

describe("themeScript", () => {
  it("stores the theme as the app's own picker does", () => {
    const store = new Map<string, string>()
    const localStorage = {
      setItem: (k: string, v: string): void => {
        store.set(k, v)
      },
    }
    new Function("localStorage", themeScript("mochi-night"))(localStorage)
    expect(store.get(THEME_STORAGE_KEY)).toBe("mochi-night")
  })
})
