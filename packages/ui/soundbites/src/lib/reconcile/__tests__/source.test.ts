/** @vitest-environment node */
import type { TakeSource } from "@soundbites/lib/reconcile/source"
import {
  sourceOf,
  sourceOfPage,
  sourcePage,
} from "@soundbites/lib/reconcile/source"
import { describe, expect, it } from "vitest"

describe("where a take can be said again from (#3339)", () => {
  it("leads a spoken card's take to its part", () => {
    expect(sourceOf({ of: "studio", ref: "spoken:scabc12.2" })).toEqual({
      kind: "spoken",
      card: "scabc12",
      part: 2,
    })
  })

  it("leads an interview take to its question, or to the card it reads", () => {
    expect(sourceOf({ of: "interview", ref: "2026-w46:a-time-you" })).toEqual({
      kind: "question",
      question: "a-time-you",
      session: null,
    })
    expect(
      sourceOf({ of: "interview", ref: "2026-w46:read:rust-ch4" })
    ).toEqual({ kind: "read", card: "rust-ch4", session: null })
    // A real step's mock session (#3844) leads back into that session.
    expect(sourceOf({ of: "interview", ref: "step-mail-1:pay" })).toEqual({
      kind: "question",
      question: "pay",
      session: "step-mail-1",
    })
    expect(
      sourceOf({ of: "interview", ref: "step-mail-1:read:epic-2931" })
    ).toEqual({ kind: "read", card: "epic-2931", session: "step-mail-1" })
    expect(sourceOf({ of: "interview", ref: "2026-w46" })).toBeNull()
    expect(sourceOf({ of: "interview", ref: "2026-w46:read:" })).toBeNull()
  })

  it("leads nowhere from a take with no page to say it again from", () => {
    for (const take of [
      { of: "studio", ref: "take:abc" },
      { of: "studio", ref: "ep04:s3:2" },
      { of: "game", ref: "401772" },
      { of: "reflection", ref: "session-7f2a" },
      { of: "rust-round", ref: "2026-w46:QM-311" },
      { of: "newer", ref: "spoken:scabc12.2" },
    ])
      expect(sourceOf(take)).toBeNull()
  })

  it("names each source as a page key that reads back whole (EDGES)", () => {
    const sources: ReadonlyArray<TakeSource> = [
      { kind: "spoken", card: "scabc12", part: 0 },
      { kind: "question", question: "a:b c", session: null },
      { kind: "question", question: "pay", session: "step-mail-1" },
      { kind: "read", card: "rust-ch4", session: null },
      { kind: "read", card: "epic:2931", session: "step:x" },
    ]
    for (const source of sources) {
      expect(sourceOfPage(sourcePage(source))).toEqual(source)
    }
    for (const page of [
      "",
      "spoken:abc",
      "spoken:abc:-1",
      "spoken:abc:",
      "question::x",
      "other:a:b",
      "read:a:b:c",
    ]) {
      expect(sourceOfPage(page)).toBeNull()
    }
  })
})
