/**
 * A promo or walkthrough in one of the app's themes (C1925): its palette is
 * that theme's own colours, and a walk's app opens in it.
 */
import { THEME_STORAGE_KEY } from "@some-ui/styles/theme/registry"
import { sessionColours } from "@some-ui/styles/theme/sources"
import { MOCHI_NIGHT } from "@some-ui/styles/theme/video-palette"
import { PaletteSchema } from "@video-motion/promo"
import { themePalette, themeScript } from "@video-motion/theme-palette"
import { describe, expect, it } from "vitest"

describe("themePalette", () => {
  it("draws Mochi Night on its own ground, ink and honey", () => {
    const night = themePalette("mochi-night")
    expect(PaletteSchema.parse(night)).toEqual(night)
    expect(night.ground).toBe(MOCHI_NIGHT.background)
    expect(night.ink).toBe(MOCHI_NIGHT.ink)
  })

  it("draws Mochi in its own roles, on its light ground", () => {
    const mochi = themePalette("mochi")
    const roles = sessionColours("mochi", [
      "--background",
      "--foreground",
      "--primary",
      "--primary-foreground",
    ])
    expect(PaletteSchema.parse(mochi)).toEqual({
      ground: roles["--background"],
      ink: roles["--foreground"],
      accent: roles["--primary"],
      accentInk: roles["--primary-foreground"],
    })
    expect(mochi.ground).not.toBe(themePalette("mochi-night").ground)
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
