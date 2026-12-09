import { readFileSync } from "node:fs"
import type { Brief, JobBrief, Prep } from "@job-desk/brief"
import {
  briefFileName,
  briefFindings,
  isBriefFileFor,
  parseJobBrief,
  standingBriefs,
} from "@job-desk/brief"
import { describe, expect, it } from "vitest"

const read = (name: string): string =>
  readFileSync(new URL(`../${name}`, import.meta.url), "utf8")

const parsed = (raw: string): JobBrief => {
  const result = parseJobBrief(raw)
  if (!result.ok) throw new Error(result.problem)
  return result.value
}

const briefOf = (file: JobBrief): Brief => {
  if (file.kind !== "brief") throw new Error("not a brief")
  return file
}

const prepOf = (file: JobBrief): Prep => {
  if (file.kind !== "prep") throw new Error("not a prep")
  return file
}

const BRIEF = briefOf(parsed(read("sample.brief.json")))
const PREP = prepOf(parsed(read("sample.prep.json")))
const BRIEF_AS = briefFileName("brief", BRIEF.outcomeId)
const PREP_AS = briefFileName("prep", PREP.outcomeId)

const first = <T>(list: ReadonlyArray<T>): T => {
  const [head] = list
  if (head === undefined) throw new Error("an empty list")
  return head
}

const parses = (value: unknown): boolean =>
  parseJobBrief(JSON.stringify(value)).ok

describe("some-ui.job-brief/1", () => {
  it("takes the samples, each ready to put", () => {
    expect(briefFindings(BRIEF, BRIEF_AS)).toEqual([])
    expect(briefFindings(PREP, PREP_AS, BRIEF.company)).toEqual([])
  })

  it("holds a brief's six cards in their order", () => {
    const [about, highlights, ...rest] = BRIEF.cards
    expect(parses({ ...BRIEF, cards: [highlights, about, ...rest] })).toBe(
      false
    )
    expect(
      parses({ ...BRIEF, cards: [about, highlights, ...rest, about] })
    ).toBe(false)
    expect(parses({ ...BRIEF, cards: BRIEF.cards.slice(0, 5) })).toBe(false)
  })

  it.each([
    [
      "a card of four points",
      { points: Array(4).fill(BRIEF.cards[0].points[0]) },
    ],
    ["a point that cites nothing", { points: [{ text: "Acme.", cites: [] }] }],
    ["a blank point", { points: [{ text: "", cites: [{ source: "s1" }] }] }],
  ])("refuses %s", (_, change) => {
    const [about, ...rest] = BRIEF.cards
    expect(
      parses({ ...BRIEF, cards: [{ ...about, ...change }, ...rest] })
    ).toBe(false)
  })

  it.each([
    ["a key the schema lacks", { ...BRIEF, email: "words of the email" }],
    ["a step that doesn't wait on me", { ...BRIEF, step: "rejected" }],
    [
      "a plain http source",
      {
        ...BRIEF,
        sources: [{ ...first(BRIEF.sources), url: "http://acme.example" }],
      },
    ],
    ["a prep's steps on a brief", { ...BRIEF, steps: PREP.steps }],
    ["a prep with no steps", { ...PREP, steps: [] }],
  ])("refuses %s", (_, value) => {
    expect(parses(value)).toBe(false)
  })

  it("holds a point to 240 characters, its one bound (C1972)", () => {
    const [about, ...rest] = BRIEF.cards
    const at = (n: number): unknown => ({
      ...BRIEF,
      cards: [
        {
          ...about,
          points: [{ text: "a".repeat(n), cites: [{ source: "s1" }] }],
        },
        ...rest,
      ],
    })
    expect(parses(at(240))).toBe(true)
    expect(parses(at(241))).toBe(false)
  })

  it("finds a point past the words a bite holds", () => {
    const [about, ...rest] = BRIEF.cards
    const long = { text: "word ".repeat(26).trim(), cites: [{ source: "s1" }] }
    expect(
      briefFindings(
        { ...BRIEF, cards: [{ ...about, points: [long] }, ...rest] },
        BRIEF_AS
      )
    ).toEqual([expect.stringMatching(/^A point on about runs past 25 words/)])
  })

  it("finds a source cited and not listed, and one listed and not cited", () => {
    expect(
      briefFindings({ ...BRIEF, sources: BRIEF.sources.slice(1) }, BRIEF_AS)
    ).toEqual(["A point on about cites s1, which sources doesn't list."])
    expect(
      briefFindings(
        {
          ...BRIEF,
          sources: [
            ...BRIEF.sources,
            { id: "s4", url: "https://x.example", title: "X" },
          ],
        },
        BRIEF_AS
      )
    ).toEqual(["No point cites s4: cite it or drop it."])
  })

  it("names a file for its kind and outcome, a correction from -r2", () => {
    expect(BRIEF_AS).toBe("job-brief-mail-18c2f0a9b3d4e5f7.json")
    expect(briefFileName("prep", "x", 2)).toBe("job-prep-x-r2.json")
    expect(isBriefFileFor("job-prep-x-r2.json", "prep", "x")).toBe(true)
    expect(isBriefFileFor("job-prep-x-r1.json", "prep", "x")).toBe(false)
    expect(isBriefFileFor("job-prep-x-r02.json", "prep", "x")).toBe(false)
    expect(isBriefFileFor("job-brief-x.json", "prep", "x")).toBe(false)
    // An id that itself ends in -r2 is its own file, not a correction of another.
    expect(isBriefFileFor("job-brief-x-r2.json", "brief", "x-r2")).toBe(true)
    expect(briefFindings(BRIEF, "job-prep-mail-18c2f0a9b3d4e5f7.json")).toEqual(
      [`The file must be named ${BRIEF_AS}, or -r2 and on for a correction.`]
    )
  })
})

describe("a prep plan", () => {
  const step = first(PREP.steps)

  it("names no company, the brief's or the fingerprint's (C1975)", () => {
    const naming = {
      ...PREP,
      steps: [
        { ...step, title: "Read up on ACME's clinics" },
        ...PREP.steps.slice(1),
      ],
    }
    expect(briefFindings(naming, PREP_AS, "Acme Inc.")).toEqual([
      'A prep plan names no company, and this one names "Acme Inc." (C1975).',
      'A prep plan names no company, and this one names "acme" (C1975).',
    ])
    const linked = {
      ...PREP,
      sources: [
        { ...first(PREP.sources), url: "https://acme.example/careers" },
      ],
    }
    expect(briefFindings(linked, PREP_AS, null)).toEqual([
      'A prep plan names no company, and this one names "acme" (C1975).',
    ])
  })

  it("reads a company's name as whole words, its generic words left out", () => {
    const words = {
      ...PREP,
      steps: [
        { ...step, title: "Practise the screen" },
        ...PREP.steps.slice(1),
      ],
    }
    expect(briefFindings(words, PREP_AS, "Screen Labs")).toEqual([
      'A prep plan names no company, and this one names "Screen Labs" (C1975).',
    ])
    expect(briefFindings(PREP, PREP_AS, "Acmeology")).toEqual([])
    expect(briefFindings(PREP, PREP_AS, "The Company Inc")).toEqual([])
  })

  it.each([
    ["meta platforms inc|data analyst|remote", "Read Meta's engineering blog"],
    ["amazon com|sde|seattle", "Study Amazon leadership principles"],
    ["hp|data analyst|remote", "Research HP's printer line"],
    ["hp inc|data analyst|remote", "Research HP's printer line"],
    ["3m company|data analyst|remote", "Study 3M's adhesives"],
    ["at t|data analyst|remote", "Study AT&T's network"],
  ])(
    "finds a company called by one word of its name (%s)",
    (fingerprint, title) => {
      const prep = {
        ...PREP,
        fingerprint,
        steps: [{ ...step, title }, ...PREP.steps.slice(1)],
      }
      expect(briefFindings(prep, PREP_AS, null)).toHaveLength(1)
    }
  )

  it.each([
    ["teach for america|data analyst|remote", "Practise for the screen"],
    ["at t|data analyst|remote", "Arrive at the call early"],
  ])(
    "leaves the short common words of a name alone (%s)",
    (fingerprint, title) => {
      const prep = {
        ...PREP,
        fingerprint,
        steps: [{ ...step, title }, ...PREP.steps.slice(1)],
      }
      expect(briefFindings(prep, PREP_AS, null)).toEqual([])
    }
  )

  it("asks for the company when no fingerprint names it", () => {
    expect(
      briefFindings({ ...PREP, fingerprint: null }, PREP_AS, null)
    ).toEqual([
      "A prep plan for a reply with no application is checked against its brief's company: pass it.",
    ])
  })

  it("covers a screen as a phone screen, then an assessment", () => {
    const swapped = { ...PREP, steps: [...PREP.steps].reverse() }
    expect(briefFindings(swapped, PREP_AS, "Acme")).toEqual([
      "The plan for this screen has steps for phone-screen then assessment only, in that order.",
    ])
    const interview = { ...PREP, step: "interview" as const }
    expect(briefFindings(interview, PREP_AS, "Acme")).toEqual([
      "The plan for this interview has steps for interview only, in that order.",
      "The plan needs 3 to 5 steps for interview, not 0.",
    ])
  })

  it("is fuller when I'm unsure or not ready (C1972)", () => {
    expect(
      briefFindings({ ...PREP, readiness: "unsure" }, PREP_AS, "Acme")
    ).toEqual([
      "The plan needs 5 to 8 steps for phone-screen, not 3.",
      "The plan needs 5 to 8 steps for assessment, not 3.",
    ])
    expect(
      briefFindings({ ...PREP, readiness: null }, PREP_AS, "Acme")
    ).toEqual([])
  })
})

describe("the file that stands", () => {
  it("is the highest revision per kind and outcome, whatever order it came in", () => {
    const fixed = { ...BRIEF, company: "Acme Health" }
    const standing = standingBriefs([
      { name: briefFileName("brief", BRIEF.outcomeId, 3), file: fixed },
      { name: BRIEF_AS, file: BRIEF },
      { name: PREP_AS, file: PREP },
      { name: briefFileName("brief", BRIEF.outcomeId, 2), file: BRIEF },
    ])
    expect(standing.get(`brief:${BRIEF.outcomeId}`)).toBe(fixed)
    expect(standing.get(`prep:${PREP.outcomeId}`)).toBe(PREP)
    expect(standing.size).toBe(2)
  })

  it("leaves out a file under a name not its own", () => {
    expect(
      standingBriefs([{ name: "job-brief-other.json", file: BRIEF }]).size
    ).toBe(0)
  })
})
