import {
  frozenFigureMatches,
  PAGE_FILTER_CAPTURE,
  pageFilterFigureKey,
} from "@/landing/frozen-evidence"
import { describe, expect, it } from "vitest"

describe("the frozen Page Filter capture", () => {
  const name = "pf-03-filmstrip.png"
  const key = pageFilterFigureKey(name)
  const original = PAGE_FILTER_CAPTURE.files[name]

  it("accepts the exact original figure", () => {
    expect(frozenFigureMatches(key, original.bytes, original.sha256)).toBe(true)
  })

  it("rejects a missing original, an old path, or a different recapture", () => {
    expect(frozenFigureMatches(key, 0, "")).toBe(false)
    expect(
      frozenFigureMatches(
        `investigations/page-filter/${name}`,
        original.bytes,
        original.sha256
      )
    ).toBe(false)
    expect(frozenFigureMatches(key, original.bytes, "f".repeat(64))).toBe(false)
  })
})
