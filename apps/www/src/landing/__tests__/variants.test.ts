/**
 * A slot's media in the reader's theme (C1925): its variants' keys, which
 * of them the page shows, and the CSS that keeps each to its theme.
 */
import type { LandingTheme } from "@/landing/themes"
import { landingThemes } from "@/landing/themes"
import {
  leadOf,
  slotKeys,
  themedOf,
  variantCss,
  variantKey,
  variantNamed,
} from "@/landing/variants"
import { SESSION_THEMES } from "@some-ui/styles/theme/registry"
import { describe, expect, it } from "vitest"

/** The session themes named, in the registry's order, each role one colour. */
const themesOf = (ids: ReadonlyArray<string>): ReadonlyArray<LandingTheme> =>
  landingThemes(
    SESSION_THEMES.filter((t) => ids.includes(t.id)),
    (_, roles) => Object.fromEntries(roles.map((r) => [r, "#000000"]))
  )

describe("variantKey", () => {
  it("puts the variant's folder before the file's name", () => {
    expect(variantKey("stills/android/09.png", "dark")).toBe(
      "stills/android/dark/09.png"
    )
    expect(variantKey("cut.mp4", "light")).toBe("light/cut.mp4")
    expect(slotKeys("clips/a/stop-1.mp4")).toEqual([
      "clips/a/stop-1.mp4",
      "clips/a/light/stop-1.mp4",
      "clips/a/dark/stop-1.mp4",
    ])
  })
})

describe("themedOf", () => {
  const key = "stills/a.png"
  const light = variantKey(key, "light")
  const dark = variantKey(key, "dark")

  it("shows both variants when the build carries both", () => {
    const t = themedOf(
      new Map([
        [key, 0],
        [light, 1],
        [dark, 2],
      ]),
      key
    )
    expect(t).toEqual({
      kind: "pair",
      light: { key: light, asset: 1 },
      dark: { key: dark, asset: 2 },
    })
    if (t !== undefined) expect(leadOf(t)).toEqual({ key: light, asset: 1 })
  })

  it("shows the slot's own file when a variant is missing or unreadable, so no theme is left with nothing", () => {
    expect(
      themedOf(
        new Map([
          [key, 0],
          [light, 1],
        ]),
        key
      )
    ).toEqual({ kind: "one", key, asset: 0 })
    expect(
      themedOf(
        new Map<string, number | null>([
          [key, 0],
          [light, 1],
          [dark, null],
        ]),
        key
      )
    ).toEqual({ kind: "one", key, asset: 0 })
    expect(themedOf(new Map([[light, 1]]), key)).toBeUndefined()
    expect(themedOf(new Map(), key)).toBeUndefined()
  })
})

describe("variantNamed", () => {
  it("reads the CSS's --media-variant, light unless it says dark", () => {
    expect(variantNamed(" dark")).toBe("dark")
    expect(variantNamed("light")).toBe("light")
    expect(variantNamed("")).toBe("light")
  })
})

describe("variantCss", () => {
  const css = variantCss(
    themesOf(["mochi", "rose-night", "mochi-night"]),
    (t) => `theme-${t.id}`,
    { light: "#fff5e7", dark: "#241a13" }
  )

  it("shows the device's variant while no theme is picked over it", () => {
    expect(css).toContain(
      `:root { --media-variant: light; --media-ground: #fff5e7; }`
    )
    expect(css).toContain(
      `@media (prefers-color-scheme: dark) { :root { --media-variant: dark; --media-ground: #241a13; } }`
    )
    expect(css).toContain(
      `@media (prefers-color-scheme: light) { :root:not(:root:has(:is(#theme-rose-night, #theme-mochi-night):checked)) [data-variant="dark"] { display: none; } }`
    )
    expect(css).toContain(
      `@media (prefers-color-scheme: dark) { :root:not(:root:has(:is(#theme-mochi):checked)) [data-variant="light"] { display: none; } }`
    )
  })

  it("shows a picked theme's variant by its mode, whatever the device says", () => {
    expect(css).toContain(
      `:root:has(:is(#theme-rose-night, #theme-mochi-night):checked) { --media-variant: dark; --media-ground: #241a13; }`
    )
    expect(css).toContain(
      `:root:has(:is(#theme-rose-night, #theme-mochi-night):checked) [data-variant="light"] { display: none; }`
    )
    expect(css).toContain(
      `:root:has(:is(#theme-mochi):checked) [data-variant="dark"] { display: none; }`
    )
  })

  it("hides by the device alone when no theme of the other mode is offered", () => {
    const lightOnly = variantCss(themesOf(["mochi"]), (t) => `theme-${t.id}`, {
      light: "#fff5e7",
      dark: "#241a13",
    })
    expect(lightOnly).toContain(
      `@media (prefers-color-scheme: light) { :root [data-variant="dark"] { display: none; } }`
    )
    expect(lightOnly).not.toContain(":is()")
  })
})
