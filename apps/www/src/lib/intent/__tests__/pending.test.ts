/**
 * @vitest-environment node
 */
import type { Intent } from "@some-ui/intent-kit"
import { describe, expect, it } from "vitest"

import { isIntentWorking } from "@/lib/intent"

describe("isIntentWorking", () => {
  it("holds for the working arm alone", () => {
    const states: ReadonlyArray<[Intent<number>, boolean]> = [
      [{ status: "idle" }, false],
      [{ status: "working" }, true],
      [{ status: "succeeded", value: 1 }, false],
      [
        {
          status: "failed",
          error: {
            kind: "unknown",
            retryable: false,
            summary: "It failed.",
            cause: null,
          },
          retry: () => undefined,
        },
        false,
      ],
    ]
    for (const [state, working] of states)
      expect(isIntentWorking(state)).toBe(working)
  })
})
