/**
 * CAP1: the colour a renderer that wraps bytes shows for a theme token
 * outside sRGB, as the Snips Capture emulator drew Mochi (#3792).
 */
import { describe, expect, it } from "vitest"

import { wrappedSrgb } from "../gamut"
import { parseOklch } from "../session-roles"

describe("wrappedSrgb", () => {
  it("names the colours the emulator drew for Mochi's cream and card", () => {
    // Measured on stills/android/09.png: the page (255.84 red) came out
    // (0,245,231), the card (256.7 red) (1,253,248).
    expect(wrappedSrgb(parseOklch("oklch(97.5% 0.022 75deg)"))).toEqual([
      0, 245, 231,
    ])
    expect(wrappedSrgb(parseOklch("oklch(99.5% 0.008 75deg)"))).toEqual([
      1, 253, 248,
    ])
  })

  it("wraps a channel below 0 to the top of the byte", () => {
    const wrapped = wrappedSrgb(parseOklch("oklch(50% 0.13 245deg)"))
    expect(wrapped).not.toBeNull()
    expect(wrapped?.[0]).toBeGreaterThan(200)
  })

  it("names nothing for a colour inside sRGB", () => {
    expect(wrappedSrgb(parseOklch("oklch(50% 0.05 75deg)"))).toBeNull()
    expect(wrappedSrgb(parseOklch("oklch(100% 0 0deg)"))).toBeNull()
    expect(wrappedSrgb(parseOklch("oklch(0% 0 0deg)"))).toBeNull()
  })
})
