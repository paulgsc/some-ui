/**
 * WT1's constructors (`waiting.ts`): a wait with no way out is constructible
 * only for a deadline of at most `BRIEF_WAIT_MS`; any wait can carry one.
 */
import { BRIEF_WAIT_MS, briefWait, waiting } from "@intent-kit/waiting"
import fc from "fast-check"
import { describe, expect, it, vi } from "vitest"

describe("waiting", () => {
  it("keeps what is said and the way out", () => {
    const letGo = vi.fn()
    const wait = waiting("Asking Android…", letGo)
    expect(wait.said).toBe("Asking Android…")
    wait.letGo?.()
    expect(letGo).toHaveBeenCalledOnce()
  })
})

describe("briefWait", () => {
  it("offers no way out for any deadline up to the brief bound", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: BRIEF_WAIT_MS }), (ms) => {
        expect(briefWait("Keeping your choice…", ms).letGo).toBeNull()
      })
    )
  })

  it("refuses a longer deadline, or none that is a real wait", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: BRIEF_WAIT_MS + 1 }),
          fc.integer({ max: 0 }),
          fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY)
        ),
        (ms) => {
          expect(() => briefWait("Sharing…", ms)).toThrow(RangeError)
        }
      )
    )
  })
})
