/**
 * The plugin's give-ups reach the app's failure log, where the owner reads
 * them, in the owner's words (CBT1, #3959): no question shown, the answer
 * lost, or Android still asking an earlier question.
 */
import { describe, expect, it } from "vitest"

import { MACHINERY } from "@/lib/home-link/__tests__/machinery"
import { classify } from "@/lib/phone-permissions/native"

const GIVE_UPS = [
  ["NO_QUESTION", /didn't show its question/],
  ["NO_ANSWER", /answer never reached the app/],
  ["STILL_ASKING", /hadn't finished with an earlier question/],
  ["ANSWER_FAILED", /couldn't read the answer/],
  ["ASK_FAILED", /couldn't ask Android/],
] as const

describe("the Permissions plugin's give-ups", () => {
  for (const [code, said] of GIVE_UPS) {
    it(`says ${code} in the owner's words, and lets it be tried again`, () => {
      const verdict = classify(
        Object.assign(new Error("Android put no question up (nearby)"), {
          code,
        })
      )
      expect(verdict.kind).toBe("unreachable")
      expect(verdict.retryable).toBe(true)
      expect(verdict.summary).toMatch(said)
      expect(MACHINERY.test(verdict.summary)).toBe(false)
      expect(verdict.summary).not.toMatch(/\b[A-Z]+_[A-Z_]+\b/)
    })
  }

  it("keeps any other failure unknown", () => {
    expect(classify(new Error("boom")).kind).toBe("unknown")
  })
})
