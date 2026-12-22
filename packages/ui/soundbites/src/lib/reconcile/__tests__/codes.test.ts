import { openingView, shownOf } from "@some-ui/shared"
/** @vitest-environment node */
import type { ProblemCode, TakeVerdict } from "@soundbites/lib/reconcile/codes"
import {
  codesOf,
  FAILED_CODES,
  GARBLED_CODES,
} from "@soundbites/lib/reconcile/codes"
import { ATTENTION_KIND } from "@soundbites/lib/reconcile/kind"
import type { AttentionTake } from "@soundbites/lib/reconcile/model"
import { describe, expect, it } from "vitest"

const verdict = (
  kind: TakeVerdict["kind"],
  reasons: ReadonlyArray<string> = []
): TakeVerdict => ({ kind, reasons, rule: "heard-1", language: null })

describe("the codes a take home couldn't hear is listed under (HEARD3)", () => {
  it("lists none for a take heard, or not judged yet", () => {
    expect(codesOf(null)).toEqual([])
    expect(codesOf(undefined)).toEqual([])
    expect(codesOf(verdict("heard"))).toEqual([])
  })

  it("gives nothing said its own code", () => {
    expect(codesOf(verdict("nothing_said"))).toEqual(["nothing_said"])
  })

  it("keeps every code of a garbled or failed take apart, in the page's order", () => {
    for (const code of GARBLED_CODES) {
      expect(codesOf(verdict("garbled", [code]))).toEqual([code])
    }
    for (const code of FAILED_CODES) {
      expect(codesOf(verdict("failed", [code]))).toEqual([code])
    }
    expect(codesOf(verdict("garbled", ["sparse", "low_confidence"]))).toEqual([
      "low_confidence",
      "sparse",
    ])
  })

  it("never drops a take for a code this phone doesn't know", () => {
    expect(codesOf(verdict("garbled", ["mumbled"]))).toEqual(["garbled"])
    expect(codesOf(verdict("garbled", ["sparse", "mumbled"]))).toEqual([
      "sparse",
      "garbled",
    ])
    expect(codesOf(verdict("garbled"))).toEqual(["garbled"])
    expect(codesOf(verdict("failed", ["unplugged"]))).toEqual(["failed"])
    // A failure's code is never read as a garble's, nor the other way.
    expect(codesOf(verdict("failed", ["sparse"]))).toEqual(["failed"])
    expect(codesOf(verdict("garbled", ["deadline"]))).toEqual(["garbled"])
  })

  it("lists each take under every code it carries, newest first, and counts each under all of them (C2652)", () => {
    const take = (
      id: string,
      day: number,
      reasons: ReadonlyArray<string>
    ): AttentionTake => ({
      id,
      of: "rust-round",
      ref: "w46:QM-311",
      recordedAt: `2026-11-${String(day).padStart(2, "0")}T09:00:00.000Z`,
      heard: null,
      verdict: verdict(
        reasons.includes("deadline") ? "failed" : "garbled",
        reasons
      ),
      hearAgain: null,
    })
    const takes = [
      take("a", 1, ["low_confidence", "sparse"]),
      take("b", 2, ["deadline"]),
      take("c", 3, ["sparse"]),
      take("e", 5, ["low_confidence"]),
    ]
    const view = openingView(ATTENTION_KIND)
    const ids = (filter: ProblemCode | null): ReadonlyArray<string> =>
      shownOf(ATTENTION_KIND, takes, { ...view, filter }, new Set()).rows.map(
        (row) => row.id
      )
    expect(ids(null)).toEqual(["e", "c", "b", "a"])
    expect(ids("low_confidence")).toEqual(["e", "a"])
    expect(ids("sparse")).toEqual(["c", "a"])
    expect(ids("deadline")).toEqual(["b"])
    const shown = shownOf(ATTENTION_KIND, takes, view, new Set())
    expect(shown.count("sparse")).toBe(2)
    expect(shown.count("repetitive")).toBe(0)
  })
})
