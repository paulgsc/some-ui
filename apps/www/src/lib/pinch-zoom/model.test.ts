/**
 * @vitest-environment node
 *
 * Zoom held to its frame: never smaller than the surface, never off it.
 */
import { describe, expect, it } from "vitest"

import {
  held,
  MAX_SCALE,
  panned,
  pinched,
  stepped,
  transformOf,
  UNZOOMED,
} from "@/lib/pinch-zoom"

const box = { width: 400, height: 200 }

describe("zoom", () => {
  it("pinches in and out, between 1x and its most", () => {
    expect(pinched(UNZOOMED, 100, 200, box).scale).toBe(2)
    expect(pinched(UNZOOMED, 100, 1000, box).scale).toBe(MAX_SCALE)
    expect(pinched(UNZOOMED, 100, 50, box)).toBe(UNZOOMED)
    expect(pinched(UNZOOMED, 0, 50, box)).toBe(UNZOOMED)
  })

  it("moves only as far as the content is larger than its box", () => {
    const two = stepped(UNZOOMED, 1, box)
    expect(panned(two, 1000, -1000, box)).toEqual({ scale: 2, x: 200, y: -100 })
    expect(panned(UNZOOMED, 50, 50, box)).toBe(UNZOOMED)
  })

  it("sits back at centre once back at 1x", () => {
    expect(held({ scale: 0.5, x: 30, y: 30 }, box)).toBe(UNZOOMED)
    expect(transformOf({ scale: 2, x: 10, y: -4 })).toBe(
      "translate(10px, -4px) scale(2)"
    )
  })
})
