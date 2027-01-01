import type { Digest } from "@job-desk/digest"
import { SUGGESTION_ENDS } from "@job-desk/digest"
import { digestFindings } from "@job-desk/findings"
import { oddsOf } from "@job-desk/odds"
import { MAX_SUGGESTIONS_PER_RUN } from "@job-desk/policy"
import { sampleDigest } from "@job-desk/sample"
import type { JobSuggestion } from "@job-desk/suggestion"
import { parseSuggestionsIndex, suggestionsFor } from "@job-desk/suggestions"
import { suggestionsDone } from "@job-desk/suggestions-done"
import { describe, expect, it } from "vitest"

const TODAY = "2026-12-31"
const job = (
  id: string,
  title: string,
  on = "2026-12-20"
): Record<string, unknown> => ({
  id,
  company: "Quill Harbor, Inc.",
  title,
  location: "Oakland, CA",
  pay: null,
  board: "indeed",
  on,
})
const indexOf = (
  suggestions: unknown,
  picked: ReadonlyArray<string> = []
): Parameters<typeof suggestionsFor>[0] => {
  const parsed = parseSuggestionsIndex(
    JSON.stringify({
      schema: "some-ui.routine-index/1",
      routine: "jobs",
      picked,
      suggestions,
    })
  )
  if (!parsed.ok) throw new Error(parsed.problem)
  return parsed.value
}

describe("which suggested jobs a run works through", () => {
  it("gives each its turn, no more than a day's at once, whichever stay unsettled", () => {
    const all = Array.from({ length: MAX_SUGGESTIONS_PER_RUN + 3 }, (_, i) =>
      job(`mail-${String(i)}`, `Role ${String(i)}`, `2026-12-${String(30 - i)}`)
    )
    const index = indexOf(all)
    const seen = new Set<string>()
    for (const day of ["2026-12-29", "2026-12-30"]) {
      const work = suggestionsFor(index, [], day)
      expect(work.read).toHaveLength(MAX_SUGGESTIONS_PER_RUN)
      expect(work.later).toBe(3)
      for (const { id } of work.read) seen.add(id)
    }
    expect(seen.size).toBe(all.length)
  })

  it("takes every one, oldest first, when they fit in a day", () => {
    const all = [job("mail-1", "B"), job("mail-2", "A", "2026-12-19")]
    const { read } = suggestionsFor(indexOf(all), [], TODAY)
    expect(read.map(({ id }) => id)).toEqual(["mail-2", "mail-1"])
  })

  it("leaves out what I picked or applied to, by company and title, however it is worked", () => {
    const work = suggestionsFor(
      indexOf(
        [
          job("mail-1", "Picked Role"),
          job("mail-2", "Applied Role"),
          job("mail-3", "New Role"),
          job("mail-4", "Applied Role (Remote - US)"),
          job("mail-6", "Applied Role | Hybrid"),
          job("mail-7", "Picked Role (On-site)"),
          job("mail-8", "Hybrid Applied Role"),
          job("mail-9", "Fully Remote Cloud Role"),
          job("mail-5", "Picked Role II"),
        ],
        [
          "quill harbor|picked role fully remote us|remote",
          "quill harbor|cloud role|remote",
        ]
      ),
      [{ company: "Quill Harbor", title: "Applied role" }],
      TODAY
    )
    expect(work.had).toEqual(["mail-1", "mail-2", "mail-4", "mail-6", "mail-7"])
    expect(work.read.map(({ id }) => id)).toEqual([
      "mail-3",
      "mail-5",
      "mail-8",
      "mail-9",
    ])
  })

  it("keeps the second of two alike for later, never as had: the first may come to nothing", () => {
    const first = job("mail-1", "New Role")
    const second = { ...job("mail-2", "New role"), location: "Chicago, IL" }
    const both = suggestionsFor(indexOf([second, first]), [], TODAY)
    expect([both.read.map(({ id }) => id), both.had, both.later]).toEqual([
      ["mail-1"],
      [],
      1,
    ])
    const { read } = suggestionsFor(indexOf([second]), [], TODAY)
    expect(read.map(({ id }) => id)).toEqual(["mail-2"])
  })

  it("drops one a month after its email, and has none from a home that lists none", () => {
    const index = indexOf([
      job("mail-1", "A", "2026-12-01"),
      job("mail-2", "B", "2026-11-30"),
    ])
    expect(suggestionsFor(index, [], TODAY).read.map(({ id }) => id)).toEqual([
      "mail-1",
    ])
    expect(suggestionsFor(indexOf(undefined), [], TODAY)).toEqual({
      read: [],
      had: [],
      later: 0,
    })
  })
})

describe("which suggested jobs' emails may leave the inbox", () => {
  const mail = (id: string, on: string): JobSuggestion => ({
    schema: "some-ui.job-suggestion/1",
    id,
    company: "Quill Harbor",
    title: "Platform Engineer",
    location: "Oakland, CA",
    pay: null,
    board: "indeed",
    on,
    sent: `${on}T20:00:00Z`,
  })
  const ended = (
    end: (typeof SUGGESTION_ENDS)[number],
    day = "2026-12-30"
  ): Pick<Digest, "day" | "scouts"> => ({
    day,
    scouts: [
      {
        scoutId: "mail-1",
        verdict: "disagree",
        note: "As it says.",
        pickId: null,
        rule: null,
        review: null,
        suggested: { end, read: null },
      },
    ],
  })
  const done = (
    on: string,
    ...digests: ReadonlyArray<Pick<Digest, "day" | "scouts">>
  ): ReadonlyArray<string> => [
    ...suggestionsDone(
      [mail("mail-1", on), mail("mail-2", TODAY)],
      digests,
      TODAY
    ),
  ]

  it.each(SUGGESTION_ENDS)("goes by the answer: %s", (end) => {
    const gone = end === "waits" ? [] : ["mail-1"]
    expect(done(TODAY, ended(end))).toEqual(gone)
    // The newest stands, but for a good one that couldn't be read since.
    expect(done(TODAY, ended(end, TODAY), ended("waits"))).toEqual(
      end === "unread" ? [] : gone
    )
    expect(done(TODAY, ended("waits", TODAY), ended(end))).toEqual([])
  })

  it("stays unanswered for as long as it is tried", () => {
    expect(done("2026-12-01")).toEqual([])
    expect(done("2026-11-30")).toEqual(["mail-1"])
  })
})

describe("a suggested job's odds", () => {
  const facts = {
    id: "a",
    requiredYears: null,
    postedOn: "2026-06-01",
    location: "Remote",
    csDegreeRequired: false,
  }
  it("count its age from its email, not from its posting", () => {
    expect(oddsOf(facts, TODAY).odds).toBeNull()
    expect(
      oddsOf({ ...facts, suggestedOn: "2026-12-28" }, TODAY)
    ).toMatchObject({ odds: 0.65, oddsWhy: "suggested 2026-12-28 · remote" })
    expect(
      oddsOf({ ...facts, suggestedOn: "2026-11-01" }, TODAY).odds
    ).toBeNull()
  })
})

describe("the answer to a suggested job", () => {
  type Answer = Digest["scouts"][number]
  type End = (typeof SUGGESTION_ENDS)[number]
  const digest = sampleDigest()
  const review = digest.scouts.find((s) => s.review !== null)?.review ?? null
  const reviewed = (fit: number): Answer["review"] =>
    review && { ...review, scores: { ...review.scores, fit } }
  const READ = {
    link: "https://remote.example/1",
    isCopy: true,
    isPlaceUnsure: false,
  }
  const answer = (end: End, part: Partial<Answer>): Answer => ({
    scoutId: "mail-18c2f0a9b3d4e5fa-a2",
    verdict: "disagree",
    note: "As it says.",
    pickId: null,
    rule: null,
    review: null,
    suggested: { end, read: null },
    ...part,
  })
  const GOOD: Readonly<Record<End, Answer>> = {
    picked: answer("picked", {
      verdict: "agree",
      pickId: digest.picks[0]?.id ?? null,
      suggested: { end: "picked", read: READ },
    }),
    waits: answer("waits", {
      verdict: "agree",
      review: reviewed(0.8),
      suggested: { end: "waits", read: READ },
    }),
    poor: answer("poor", {
      review: reviewed(0.2),
      suggested: { end: "poor", read: READ },
    }),
    unread: answer("unread", { verdict: "not-found" }),
    closed: answer("closed", { rule: "no longer open" }),
    had: answer("had", { rule: "already yours" }),
  }
  const findings = (said: Answer): ReadonlyArray<string> =>
    digestFindings({ ...digest, scouts: [...digest.scouts, said] }).map(
      ({ path }) => path.replace(/^scouts\.\d+\./, "")
    )

  it.each(SUGGESTION_ENDS)("says %s one way", (end) => {
    expect(findings(GOOD[end])).toEqual([])
    for (const other of SUGGESTION_ENDS) {
      if (other === end) continue
      const read = GOOD[end].suggested?.read ?? null
      const said = { ...GOOD[end], suggested: { end: other, read } }
      expect([other, findings(said).length > 0]).toEqual([other, true])
    }
  })

  it("names a closed one and one I had by the rule's own words", () => {
    for (const end of ["closed", "had"] as const)
      for (const rule of [null, "senior title"])
        expect(findings({ ...GOOD[end], rule })).toContain("suggested.end")
    const by = { ...GOOD.poor, review: null }
    expect(findings({ ...by, rule: "senior title" })).toEqual([])
    for (const rule of ["no longer open", "already yours", "already decided"])
      expect(findings({ ...by, rule })).toEqual(["suggested.end"])
  })

  it("is given once", () => {
    const scouts = [...digest.scouts, GOOD.had, GOOD.waits]
    expect(
      digestFindings({ ...digest, scouts }).map(({ message }) => message)
    ).toEqual(["answered twice"])
  })

  it("leaves no pick of one without a cover letter", () => {
    const [first, ...rest] = digest.picks
    if (first === undefined) throw new Error("no pick")
    const bare = { ...first, kit: { ...first.kit, coverLetter: null } }
    const paths = (scouts: Digest["scouts"]): ReadonlyArray<string> =>
      digestFindings({ ...digest, picks: [bare, ...rest], scouts }).map(
        ({ path }) => path
      )
    expect(paths(digest.scouts)).toEqual([])
    expect(paths([...digest.scouts, GOOD.picked])).toEqual([
      "picks.0.kit.coverLetter",
    ])
  })

  it("is said of a suggested job alone, and always", () => {
    expect(findings({ ...GOOD.unread, suggested: null })).toEqual(["suggested"])
    expect(findings({ ...GOOD.unread, scoutId: "sc-1" })).toEqual(["suggested"])
  })

  it("lets its pick's posting be older than any other's", () => {
    const [first, ...rest] = digest.picks
    if (first === undefined) throw new Error("no pick")
    const posting = { ...first.posting, postedOn: "2026-01-05" }
    const old = { ...digest, picks: [{ ...first, posting }, ...rest] }
    const paths = (scouts: Digest["scouts"]): ReadonlyArray<string> =>
      digestFindings({ ...old, scouts }).map(({ path }) => path)
    expect(paths(digest.scouts)).toEqual(["picks.0.posting.postedOn"])
    expect(paths([...digest.scouts, GOOD.picked])).toEqual([])
    // A scout's pick is held to its posting's day, whatever else was suggested.
    const scout = { ...GOOD.picked, scoutId: "sc-9", suggested: null }
    const other = { ...GOOD.picked, pickId: digest.picks[1]?.id ?? null }
    expect(paths([...digest.scouts, scout])).toContain(
      "picks.0.posting.postedOn"
    )
    expect(paths([...digest.scouts, other])).toContain(
      "picks.0.posting.postedOn"
    )
  })
})
