import {
  lastNext,
  OPENING_SITUATION,
  prepare,
  SITUATIONS,
  weekFileName,
} from "@interview-week/lib/monday/bundle"
import type { Bundle, MailboxFile } from "@interview-week/lib/monday/bundle"
import { finish } from "@interview-week/lib/monday/finish"
import {
  interviewEssayFit,
  MONIKER,
  sampleInterviewEssay,
} from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

import { COMMIT, corpus, rehearsal, valuesFor } from "./fixture"

/** Monday 16 November 2026, 03:41 Pacific: when the routine runs. */
const MONDAY = new Date("2026-11-16T11:41:00Z")
const WEEK_MS = 7 * 86_400_000

/** The weeks the routine writes over `n` Mondays, each from the ones before. */
function run(n: number): Array<Bundle> {
  const brief: Array<{ name: string; body: unknown }> = []
  const bundles: Array<Bundle> = []
  for (let i = 0; i < n; i += 1) {
    const { bundle } = prepare({
      commit: COMMIT,
      now: new Date(MONDAY.getTime() + i * WEEK_MS),
      brief,
      corpus,
    })
    bundles.push(bundle)
    const done = finish({
      bundle,
      values: valuesFor(bundle),
      resumeEmployers: [],
    })
    if (!done.ok) throw new Error(done.problems.join("\n"))
    for (const file of done.files) {
      brief.push({
        name: file.name,
        body: {
          ...file.body,
          company: { ...file.body.company, name: `Tidewell ${i}` },
        },
      })
    }
  }
  return bundles
}

describe("the interview week's choices", () => {
  it("asks one question from each family, and a decision from the newest call", () => {
    const [first] = run(1)
    expect(first?.next?.id).toBe("2026-w47")
    expect(
      first?.next?.questions.map((q) => [q.id, q.family, q.targetSeconds])
    ).toEqual([
      ["walk-me-through", "about-yourself", 90],
      ["conflict", "a-time-you", 120],
      ["why-this-role", "why-this-role", 60],
      ["strength", "strengths-weaknesses", 90],
      ["decision-c266", "decision", 120],
    ])
    expect(first?.next?.questions[4]?.call?.chose).toBe("what C266 chose")
  })

  it("rotates each family's variants and each call, least recently asked first", () => {
    const weeks = run(6).map((b) => b.next?.questions ?? [])
    expect(weeks.map((qs) => qs[1]?.variant)).toEqual([
      "conflict",
      "failure",
      "success",
      "ambiguity",
      "feedback",
      "conflict",
    ])
    expect(weeks.map((qs) => qs[4]?.id)).toEqual([
      "decision-c266",
      "decision-c265",
      "decision-c9",
      "decision-c266",
      "decision-c265",
      "decision-c9",
    ])
  })

  it("draws a card from an epic, a doc and an invariant, each in its own situation, rotated", () => {
    const weeks = run(3).map((b) => b.next?.cards ?? [])
    expect(weeks.map((cs) => cs.map((c) => c.id))).toEqual([
      ["opening", "epic-2931", "doc-asks", "invariant-rs1"],
      ["opening", "epic-server-800", "doc-ui-fit-readme", "invariant-l3"],
      ["opening", "epic-2931", "doc-asks", "invariant-rs1"],
    ])
    for (const [opening, ...cards] of weeks) {
      expect(opening).toMatchObject({
        source: { kind: "opening" },
        situation: OPENING_SITUATION,
      })
      expect(new Set(cards.map((c) => c.situation)).size).toBe(cards.length)
      for (const c of cards)
        expect(Object.values(SITUATIONS)).toContain(c.situation)
    }
    expect(weeks[1]?.[1]?.situation).toBe(SITUATIONS["recorded-update"])
  })

  it("tops the cards up from another kind when one has none", () => {
    const { bundle } = prepare({
      commit: COMMIT,
      now: MONDAY,
      brief: [],
      corpus: { ...corpus, epics: [] },
    })
    expect(bundle.next?.cards.map((c) => c.id)).toEqual([
      "opening",
      "doc-asks",
      "invariant-rs1",
      "doc-ui-fit-readme",
    ])
  })

  it("opens the cards on the essay's opening: the moniker, the week's questions, and what last week's essay pointed to next (IW10)", () => {
    const sample = sampleInterviewEssay()
    if (!sample.ok) throw new Error(sample.problems.join("; "))
    const after: Record<string, string> = {
      "2026-w45": "2026-w46",
      "2026-w46": "2026-w47",
      "2026-w47": "2026-w48",
    }
    const essay = (week: string, said: string, r = ""): MailboxFile => ({
      name: `interview-essay-${week}${r}.json`,
      body: {
        ...sample.value,
        week: { ...sample.value.week, id: week },
        weeks: {
          ...sample.value.weeks,
          weeks: [week],
          rows: sample.value.weeks.rows.map((row) => ({
            ...row,
            cells: row.cells.slice(-1),
          })),
        },
        next: { said, week: after[week], topics: [`${said} topic`] },
      },
    })
    const brief = [
      essay("2026-w45", "Older."),
      essay("2026-w46", "Fewer fillers in a story."),
      essay("2026-w47", "This week's own, not yet."),
    ]
    expect(lastNext(brief, "2026-w47")).toEqual({
      said: "Fewer fillers in a story.",
      week: "2026-w47",
      topics: ["Fewer fillers in a story. topic"],
    })
    // A correction's over the first, by its number, not its name's order.
    const corrected = [
      ...brief,
      essay("2026-w46", "Corrected again.", "-r10"),
      essay("2026-w46", "Corrected.", "-r2"),
    ]
    expect(lastNext(corrected, "2026-w47")?.said).toBe("Corrected again.")
    // A correction that doesn't read leaves the essay it would correct.
    expect(
      lastNext(
        [
          ...brief,
          { name: "interview-essay-2026-w46-r3.json", body: { next: 3 } },
        ],
        "2026-w47"
      )?.said
    ).toBe("Fewer fillers in a story.")
    expect(lastNext([], "2026-w47")).toBeNull()
    // Last week's essay still waiting: the one before spoke to another week.
    expect(lastNext([brief[0]!], "2026-w47")).toBeNull()
    const { bundle } = prepare({ commit: COMMIT, now: MONDAY, brief, corpus })
    const opening = bundle.next?.cards[0]
    expect(opening?.id).toBe("opening")
    expect(opening?.material).toContain(MONIKER)
    expect(opening?.material).toContain("Fewer fillers in a story.")
    for (const q of bundle.next?.questions ?? []) {
      expect(opening?.material).toContain(q.asks)
    }
  })

  it("owes nothing when the mailbox holds the week, and names a file it can't read", () => {
    const [first] = run(1)
    const done = finish({
      bundle: first!,
      values: valuesFor(first!),
      resumeEmployers: [],
    })
    if (!done.ok) throw new Error("not ready")
    const brief = [
      { name: weekFileName("2026-w47"), body: done.files[0]?.body },
      { name: weekFileName("2026-w40"), body: { schema: "nope" } },
      { name: "rust-week-2026-w47.json", body: {} },
    ]
    const { bundle } = prepare({ now: MONDAY, commit: COMMIT, brief, corpus })
    expect(bundle.next).toBeNull()
    expect(bundle.unread.map((u) => u.name)).toEqual([
      "interview-week-2026-w40.json",
    ])
  })
})

describe("a real step's choices (#3844)", () => {
  it("hands each step owed its plan's questions, two reads of my work given in an interview, and the deck's facts", () => {
    const { bundle } = prepare({
      now: new Date("2026-12-11T15:00:00Z"),
      commit: COMMIT,
      brief: [],
      corpus,
      rehearsals: [rehearsal("mail-1", "assessment", "2026-12-15")],
    })
    const [step] = bundle.steps
    expect(step).toMatchObject({
      id: "step-mail-1",
      kind: "assessment",
      company: "Acme",
      role: "Data Analyst",
      due: "2026-12-15T23:59:00-08:00",
      pages: [{ url: "https://acme.example/careers", title: "Careers" }],
    })
    expect(step?.found.job).toEqual(["SQL dashboards on clinic data."])
    expect(step?.questions.map((q) => [q.id, q.family])).toEqual([
      ["your-experience", "the-role"],
      ["talk-me-through", "approach"],
      ["trade-offs", "approach"],
      ["testing-it", "approach"],
    ])
    expect(step?.cards.map((c) => c.situation)).toEqual([
      SITUATIONS["interview-project"],
      SITUATIONS["demo-opening"],
    ])
    expect(bundle.work?.commit).toBe(COMMIT)
  })

  it("asks two interviews in one run about different calls", () => {
    const { bundle } = prepare({
      now: new Date("2026-12-11T15:00:00Z"),
      commit: COMMIT,
      brief: [],
      corpus,
      rehearsals: [
        rehearsal("mail-1", "interview", "2026-12-15"),
        rehearsal("mail-2", "interview", "2026-12-16"),
      ],
    })
    const calls = bundle.steps.map(
      (s) => s.questions.find((q) => q.family === "decision")?.call?.id
    )
    expect(calls[0]).not.toBe(calls[1])
  })

  it("asks a step about another call than the week written in the same run", () => {
    const { bundle } = prepare({
      now: MONDAY,
      commit: COMMIT,
      brief: [],
      corpus,
      rehearsals: [rehearsal("mail-1", "interview", "2026-11-18")],
    })
    const week = bundle.next?.questions.find((q) => q.family === "decision")
    const step = bundle.steps[0]?.questions.find((q) => q.family === "decision")
    expect(week?.call?.id).toBeDefined()
    expect(step?.call?.id).not.toBe(week?.call?.id)
  })

  it("names no body of work when nothing is owed", () => {
    const { bundle } = prepare({
      now: MONDAY,
      commit: COMMIT,
      brief: [],
      corpus,
    })
    const done = finish({
      bundle,
      values: valuesFor(bundle),
      resumeEmployers: [],
    })
    if (!done.ok) throw new Error("not ready")
    const held = prepare({
      now: MONDAY,
      commit: COMMIT,
      brief: [{ name: weekFileName("2026-w47"), body: done.files[0]?.body }],
      corpus,
    })
    expect(held.bundle.work).toBeNull()
    expect(held.bundle.steps).toEqual([])
  })
})

describe("where a read is given (EF2)", () => {
  it("fits every card's scene the essay draws it on, with a script under it: code writes it, and no week can shorten it", () => {
    const sample = sampleInterviewEssay()
    if (!sample.ok) throw new Error(sample.problems.join("; "))
    for (const situation of [...Object.values(SITUATIONS), OPENING_SITUATION]) {
      const essay = structuredClone(sample.value)
      for (const read of essay.reads) {
        read.situation = situation
        read.script = "One line of the script."
      }
      const fit = interviewEssayFit(essay)
      expect(fit.problems, situation).toEqual([])
      for (const scene of fit.scenes.filter((s) => s.id.startsWith("card-")))
        expect(scene.scale, situation).toBe(1)
    }
  })
})
