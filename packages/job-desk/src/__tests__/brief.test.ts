import { readFileSync } from "node:fs"
import type { JobBrief } from "@job-desk/brief"
import {
  briefFileName,
  briefFindings,
  isBriefFileFor,
  KINDS_OF,
  parseJobBrief,
  standingBriefs,
  stepOf,
} from "@job-desk/brief"
import { NEXT_STEP_KINDS } from "@job-desk/request"
import { WAITING_OUTCOMES } from "@job-desk/waiting"
import { describe, expect, it } from "vitest"

const read = (name: string): string =>
  readFileSync(new URL(`../${name}`, import.meta.url), "utf8")

const parsed = (raw: string): JobBrief => {
  const result = parseJobBrief(raw)
  if (!result.ok) throw new Error(result.problem)
  return result.value
}

type Brief3 = Extract<JobBrief, { schema: "some-ui.job-brief/3" }>

const asBrief = (value: unknown): JobBrief => parsed(JSON.stringify(value))

const SAMPLE = parsed(read("sample.brief.json"))
if (SAMPLE.schema !== "some-ui.job-brief/3") throw new Error("a /3 sample")
const BRIEF: Brief3 = SAMPLE
const BRIEF_AS = briefFileName(BRIEF.outcomeId)
const [STEP, JOB, ...REST] = BRIEF.cards
const [, , COMPANY, , , FIT_FOR, FIT_AGAINST, SUGGESTION] = BRIEF.cards

/** The sample as a /2 deck: no highlights or lowlights, and a page as `portal`. */
const BRIEF_2 = {
  ...BRIEF,
  schema: "some-ui.job-brief/2",
  cards: [
    {
      card: "step",
      kind: STEP.kind,
      by: STEP.by,
      minutes: STEP.minutes,
      portal: STEP.act?.via === "link" ? STEP.act.url : null,
    },
    JOB,
    COMPANY,
    FIT_FOR,
    FIT_AGAINST,
    SUGGESTION,
  ],
}

const READY_REPLY = {
  via: "reply",
  to: "recruiting@acme.example",
  subject: "Re: Next steps for the Data Analyst role",
  body: "Hi,\n\nThursday at 10am works for me. Thank you!",
}

const first = <T>(list: ReadonlyArray<T>): T => {
  const [head] = list
  if (head === undefined) throw new Error("an empty list")
  return head
}

const parses = (value: unknown): boolean =>
  parseJobBrief(JSON.stringify(value)).ok

describe("some-ui.job-brief/3", () => {
  it("takes the sample, ready to put", () => {
    expect(briefFindings(BRIEF, BRIEF_AS)).toEqual([])
  })

  it("holds the eight cards in their order, the step first", () => {
    expect(parses({ ...BRIEF, cards: [JOB, STEP, ...REST] })).toBe(false)
    expect(parses({ ...BRIEF, cards: [...BRIEF.cards, JOB] })).toBe(false)
    expect(parses({ ...BRIEF, cards: BRIEF.cards.slice(0, 7) })).toBe(false)
    // A /3 without highlights and lowlights is a /2's cards under the wrong name.
    expect(parses({ ...BRIEF_2, schema: "some-ui.job-brief/3" })).toBe(false)
  })

  it("still reads a /2 deck, and its page as a link", () => {
    const old = asBrief(BRIEF_2)
    expect(briefFindings(old, BRIEF_AS)).toEqual([])
    expect(stepOf(old)).toEqual(stepOf(BRIEF))
    expect(
      stepOf(
        asBrief({
          ...BRIEF_2,
          cards: [
            { ...BRIEF_2.cards[0], portal: null },
            ...BRIEF_2.cards.slice(1),
          ],
        })
      ).act
    ).toBeNull()
    // A /2 with an act, or eight cards, is neither version.
    expect(parses({ ...BRIEF, schema: "some-ui.job-brief/2" })).toBe(false)
  })

  it("takes a ready reply as the step's act", () => {
    const file = asBrief({
      ...BRIEF,
      cards: [{ ...STEP, act: READY_REPLY }, JOB, ...REST],
    })
    expect(stepOf(file).act).toEqual(READY_REPLY)
    // Tabs and CRLF line breaks are a mail body's own.
    const crlf = { ...READY_REPLY, body: "Hi,\r\n\tThursday works." }
    expect(
      parses({ ...BRIEF, cards: [{ ...STEP, act: crlf }, JOB, ...REST] })
    ).toBe(true)
  })

  it.each([
    ["an address that isn't one", { ...READY_REPLY, to: "Acme recruiting" }],
    ["a subject over two lines", { ...READY_REPLY, subject: "Re: a\nb" }],
    ["an empty body", { ...READY_REPLY, body: "" }],
    ["a body past its bound", { ...READY_REPLY, body: "a".repeat(1_501) }],
    ["a body with a control character", { ...READY_REPLY, body: "a\u0007" }],
    ["a body with a form feed", { ...READY_REPLY, body: "a\u000c" }],
    ["a reply with a page too", { ...READY_REPLY, url: "https://a.example" }],
    ["a way the phone doesn't have", { via: "call", to: "+15550100" }],
  ])("refuses a reply act with %s", (_, act) => {
    expect(parses({ ...BRIEF, cards: [{ ...STEP, act }, JOB, ...REST] })).toBe(
      false
    )
  })

  it("refuses a /1 file, retired whole", () => {
    expect(parses({ ...BRIEF, schema: "some-ui.job-brief/1" })).toBe(false)
  })

  it.each([
    ["a step in words of the email", { ...STEP, asks: "Book a time" }],
    ["a step of a kind the phone has no words for", { ...STEP, kind: "chat" }],
    [
      "a plain http page",
      { ...STEP, act: { via: "link", url: "http://assess.example" } },
    ],
    ["a /2 portal on a /3 step", { ...STEP, portal: "https://a.example" }],
    ["a day with a time", { ...STEP, by: "2026-12-12T09:00:00Z" }],
    ["no minutes at all", { ...STEP, minutes: 0 }],
    ["past a working day", { ...STEP, minutes: 481 }],
    ["points on the step", { ...STEP, points: JOB.points }],
  ])("refuses %s", (_, step) => {
    expect(parses({ ...BRIEF, cards: [step, JOB, ...REST] })).toBe(false)
  })

  it("takes a step with nothing known but its kind", () => {
    const bare = {
      card: "step",
      kind: "reply",
      by: null,
      minutes: null,
      act: null,
    }
    expect(
      parses({ ...BRIEF, outcome: "reply", cards: [bare, JOB, ...REST] })
    ).toBe(true)
  })

  it.each([
    ["a card of four points", { points: Array(4).fill(first(JOB.points)) }],
    ["a point that cites nothing", { points: [{ text: "Acme.", cites: [] }] }],
    ["a blank point", { points: [{ text: "", cites: [{ source: "s1" }] }] }],
  ])("refuses %s", (_, change) => {
    expect(
      parses({ ...BRIEF, cards: [STEP, { ...JOB, ...change }, ...REST] })
    ).toBe(false)
  })

  it.each([
    ["a key the schema lacks", { ...BRIEF, email: "words of the email" }],
    ["an outcome that doesn't wait on me", { ...BRIEF, outcome: "rejected" }],
    [
      "a plain http source",
      {
        ...BRIEF,
        sources: [{ ...first(BRIEF.sources), url: "http://acme.example" }],
      },
    ],
  ])("refuses %s", (_, value) => {
    expect(parses(value)).toBe(false)
  })

  it("holds a point to 240 characters, its one bound (C1972)", () => {
    const at = (n: number): unknown => ({
      ...BRIEF,
      cards: [
        STEP,
        {
          ...JOB,
          points: [{ text: "a".repeat(n), cites: [{ source: "s1" }] }],
        },
        ...REST,
      ],
    })
    expect(parses(at(240))).toBe(true)
    expect(parses(at(241))).toBe(false)
  })

  it("finds a point past the words a bite holds", () => {
    const long = { text: "word ".repeat(26).trim(), cites: [{ source: "s1" }] }
    expect(
      briefFindings(
        { ...BRIEF, cards: [STEP, { ...JOB, points: [long] }, ...REST] },
        BRIEF_AS
      )
    ).toEqual([expect.stringMatching(/^A point on job runs past 25 words/)])
  })

  it("finds a fit that claims what the evidence doesn't, and lets a lack say it", () => {
    const point = (
      text: string
    ): { text: string; cites: Array<{ evidence: string }> } => ({
      text,
      cites: [{ evidence: "resume" }],
    })
    const with_ = (forText: string, againstText: string): JobBrief => {
      const [step, job, company, high, low, fitFor, fitAgainst, suggestion] =
        BRIEF.cards
      return {
        ...BRIEF,
        cards: [
          step,
          job,
          company,
          high,
          low,
          { ...fitFor, points: [point(forText)] },
          { ...fitAgainst, points: [point(againstText)] },
          suggestion,
        ],
      }
    }
    expect(
      briefFindings(
        with_("I run Kubernetes clusters daily.", "No Looker."),
        BRIEF_AS
      )
    ).toEqual([
      'A point on fit-for claims "Kubernetes", which the evidence doesn\'t support.',
    ])
    expect(
      briefFindings(
        with_(
          "SQL on clinic data.",
          "It wants Kubernetes, which I haven't used."
        ),
        BRIEF_AS
      )
    ).toEqual([])
  })

  it("finds a step its outcome can't be, for every outcome and kind", () => {
    for (const outcome of WAITING_OUTCOMES) {
      for (const kind of NEXT_STEP_KINDS) {
        const file: JobBrief = {
          ...BRIEF,
          outcome,
          cards: [{ ...STEP, kind }, JOB, ...REST],
        }
        const fits = KINDS_OF[outcome].includes(kind)
        expect(briefFindings(file, BRIEF_AS), `${outcome} ${kind}`).toEqual(
          fits
            ? []
            : [expect.stringMatching(new RegExp(`^A ${outcome} asks for `))]
        )
      }
    }
  })

  it("gives every kind to exactly one outcome", () => {
    const given = WAITING_OUTCOMES.flatMap((o) => KINDS_OF[o])
    expect([...given].sort()).toEqual([...NEXT_STEP_KINDS].sort())
  })

  it("finds a source cited and not listed, and one listed and not cited", () => {
    expect(
      briefFindings({ ...BRIEF, sources: BRIEF.sources.slice(1) }, BRIEF_AS)
    ).toEqual([
      "A point on job cites s1, which sources doesn't list.",
      "A point on job cites s1, which sources doesn't list.",
      "A point on highlights cites s1, which sources doesn't list.",
      "A point on lowlights cites s1, which sources doesn't list.",
      "A point on suggestion cites s1, which sources doesn't list.",
    ])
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

  it("names a file for its outcome, a correction from -r2", () => {
    expect(BRIEF_AS).toBe("job-brief-mail-18c2f0a9b3d4e5f7.json")
    expect(briefFileName("x", 2)).toBe("job-brief-x-r2.json")
    expect(isBriefFileFor("job-brief-x-r2.json", "x")).toBe(true)
    expect(isBriefFileFor("job-brief-x-r1.json", "x")).toBe(false)
    expect(isBriefFileFor("job-brief-x-r02.json", "x")).toBe(false)
    expect(isBriefFileFor("job-prep-x.json", "x")).toBe(false)
    // An id that itself ends in -r2 is its own file, not a correction of another.
    expect(isBriefFileFor("job-brief-x-r2.json", "x-r2")).toBe(true)
    expect(briefFindings(BRIEF, "job-brief-mail-other.json")).toEqual([
      `The file must be named ${BRIEF_AS}, or -r2 and on for a correction.`,
    ])
  })
})

describe("the file that stands", () => {
  it("is the highest revision per outcome, whatever order it came in", () => {
    const fixed = { ...BRIEF, company: "Acme Health" }
    const other = { ...BRIEF, outcomeId: "mail-2" }
    const standing = standingBriefs([
      { name: briefFileName(BRIEF.outcomeId, 3), file: fixed },
      { name: BRIEF_AS, file: BRIEF },
      { name: briefFileName("mail-2"), file: other },
      { name: briefFileName(BRIEF.outcomeId, 2), file: BRIEF },
    ])
    expect(standing.get(BRIEF.outcomeId)).toBe(fixed)
    expect(standing.get("mail-2")).toBe(other)
    expect(standing.size).toBe(2)
  })

  it("leaves out a file under a name not its own", () => {
    expect(
      standingBriefs([{ name: "job-brief-other.json", file: BRIEF }]).size
    ).toBe(0)
  })
})
