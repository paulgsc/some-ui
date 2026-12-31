import type { HomeAnswer } from "@some-ui/core-utils"
import { QuickfirePickSchema } from "@some-ui/interview-week"
import { describe, expect, it } from "vitest"

import { readCame } from "@/lib/home-link/readings-asked"
import type { CameAnswer } from "@/lib/quickfire/reflection"
import { isSettled, reflectionRef, reflects } from "@/lib/quickfire/reflection"
import { QUICKFIRE_WORDS } from "@/lib/quickfire/words"
import { TYPESCRIPT } from "./fixture"

const AT = "2027-01-14T10:20:00Z"
const NOTE = "0b7c6a52-9d1f-4c1e-8a55-3f6f1f0f7a10"

const written = {
  at: AT,
  outcome: "written" as const,
  about: "satisfies",
  page: { title: "What satisfies keeps", covers: "satisfies" },
}
const refused = {
  at: AT,
  outcome: "refused" as const,
  about: "sourdough",
  why: "It is about bread.",
}

const listing = (...asked: ReadonlyArray<unknown>): HomeAnswer => ({
  status: 200,
  body: JSON.stringify({ asked }),
})
const said = (note: string, answer: unknown): unknown => ({
  note,
  ref: `${TYPESCRIPT.id}:reflection`,
  saidAt: AT,
  answer,
})

describe("a round's reflection", () => {
  it("comes with the weeks from January 4 on, never the one before", () => {
    expect(reflects({ opens: "2026-12-28T00:00:00-08:00" })).toBe(false)
    expect(reflects({ opens: "2027-01-04T00:00:00-08:00" })).toBe(true)
    expect(reflects(TYPESCRIPT)).toBe(true)
  })

  it("names its set, and no card can have its name", () => {
    expect(reflectionRef("2027-w02-react-2")).toBe(
      "2027-w02-react-2:reflection"
    )
    expect(QuickfirePickSchema.shape.card.safeParse("reflection").success).toBe(
      false
    )
  })
})

describe("what came of it", () => {
  it.each<[string, HomeAnswer, CameAnswer["kind"]]>([
    ["a home from before it", { status: 404, body: "" }, "olderHome"],
    ["one that only puts there", { status: 405, body: "" }, "olderHome"],
    ["a busy home", { status: 429, body: "" }, "busy"],
    ["a fault", { status: 500, body: "" }, "unreachable"],
    ["a body it can't read", { status: 200, body: "{}" }, "unreadable"],
    ["a list without it", listing(said("another", refused)), "notHeld"],
  ])("reads %s as itself", (_, answer, kind) => {
    expect(readCame(NOTE, answer)).toEqual({ kind })
  })

  it.each([
    [null, false, /^Not read yet/],
    [written, true, /“What satisfies keeps”.*home's Readings page/],
    [refused, true, /^No reading on this: sourdough\. It is about bread\.$/],
    [{ at: AT, outcome: "none" }, true, /no ask for a reading/],
    [{ at: AT, outcome: "later" }, true, /can't read what came of it/],
  ])("finds its own answer in the list: %j", (answer, settled, words) => {
    const came = readCame(
      NOTE,
      listing(said("another", { outcome: 1 }), said(NOTE, answer))
    )
    expect(came.kind).toBe("listed")
    expect(isSettled(came)).toBe(settled)
    expect(QUICKFIRE_WORDS.cameWords(came)).toMatch(words)
  })

  it("says each reason this phone has none in its own words, and never the machinery", () => {
    const kinds = [
      "notHeld",
      "olderHome",
      "unpaired",
      "busy",
      "unreadable",
      "unreachable",
    ] as const
    const words = kinds.map((kind) => QUICKFIRE_WORDS.cameWords({ kind }))
    expect(new Set([QUICKFIRE_WORDS.cameWords(undefined), ...words]).size).toBe(
      kinds.length + 1
    )
    for (const each of words)
      expect(each).not.toMatch(/\d{3}|request|route|mailbox|routine/i)
  })
})
