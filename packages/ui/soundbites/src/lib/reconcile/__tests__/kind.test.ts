/** @vitest-environment node */
import { shownOf } from "@some-ui/shared"
import { ATTENTION_KIND } from "@soundbites/lib/reconcile/kind"
import type { AttentionTake } from "@soundbites/lib/reconcile/model"
import { describe, expect, it } from "vitest"

const take = (id: string, recordedAt: string): AttentionTake => ({
  id,
  of: "rust-round",
  ref: "w46:QM-311",
  recordedAt,
  heard: "the borrow checker sad",
  verdict: {
    kind: "garbled",
    reasons: ["low_confidence"],
    rule: "heard-1",
    language: { heard: "en", expected: "en" },
  },
  hearAgain: null,
})

describe("the takes needing attention, in order", () => {
  it.each([
    ["newest", ["late", "early", "unread"]],
    ["oldest", ["early", "late", "unread"]],
  ] as const)(
    "puts a time this phone can't read last, %s first",
    (order, ids) => {
      const takes = [
        take("unread", "not a time"),
        take("early", "2026-11-10T09:00:00Z"),
        take("late", "2026-11-10T09:00:00.500Z"),
      ]
      const view = { order, filter: null }
      expect(
        shownOf(ATTENTION_KIND, takes, view, new Set()).rows.map(({ id }) => id)
      ).toEqual(ids)
    }
  )
})
