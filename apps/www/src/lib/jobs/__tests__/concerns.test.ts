/**
 * Today's concerns (JC4, #4552) over the fictional inbox: each ask that waits
 * on me is in exactly one concern and one next step, by what its message says
 * and never by a guess, and answering one touches no other.
 */
import type { Request } from "@some-ui/job-desk"
import { BOARD_NOTICE_NOTES, JobBriefSchema } from "@some-ui/job-desk"
import { sampleBrief } from "@some-ui/job-desk/sample"
import { describe, expect, it } from "vitest"

import { ASKS_NOW, seedRequests } from "@/test-support/jobs-asks"
import { briefView } from "@/lib/jobs/briefs"
import { CONCERN_WORDS } from "@/lib/jobs/concern-words"
import type { Ask, AskDay, Level } from "@/lib/jobs/concerns"
import {
  asksAt,
  asksOf,
  byConcern,
  byStep,
  isNear,
  levelOf,
  levelSearch,
  nextStepOf,
  opensConcern,
  opensStep,
  wayTo,
} from "@/lib/jobs/concerns"
import { applicationsOf, courseOf } from "@/lib/jobs/course"
import type { JobEvent } from "@/lib/jobs/model"
import { createJobsRuntime } from "@/lib/jobs/runtime"
import { followed, letGo, opened, tidings } from "@/lib/jobs/today-list"

import { digest, ports } from "./fixture"

const TODAY = "2026-12-29"
const dayOf = (at: Date): string => at.toISOString().slice(0, 10)

const inbox = (): ReturnType<typeof createJobsRuntime> => {
  const jobs = createJobsRuntime(
    ports({ now: () => new Date(ASKS_NOW), dayOf: () => TODAY })
  )
  seedRequests(jobs)
  return jobs
}
const asksIn = (
  jobs: ReturnType<typeof createJobsRuntime>
): ReadonlyArray<Ask> => asksOf(jobs.getSnapshot().state)

const said = (a: Ask): ReadonlyArray<string | null> => [
  a.company,
  a.step,
  a.day === null ? null : `${a.day.is} ${a.day.day}`,
]

/**
 * JT1. The family: how the job an ask is about stands on this phone, whether
 * the ask came before, on or after the day I said I sent it, and what was
 * said of the ask since; each alone and beside a second ask of its job.
 */
describe("JT1: every ask that waits on me is on Today once", () => {
  const DAY = "2026-12-10"
  const [pick] = digest(DAY).picks
  const ref = { day: DAY, pickId: pick.id, fingerprint: pick.fingerprint }
  const mine = (id: string, on: string): { id: string; at: string } => ({
    id,
    at: `${on}T20:00:00Z`,
  })
  const taken: JobEvent = { ...mine("t", DAY), type: "taken", ...ref }
  const debrief = (result: "submitted" | "gave-up"): JobEvent => ({
    ...mine("d", "2026-12-12"),
    type: "debrief",
    ...ref,
    minutes: null,
    friction: null,
    chips: [],
    what: "",
    voice: [],
    result,
  })
  const JOBS: Readonly<
    Record<string, { log: ReadonlyArray<JobEvent>; digest: boolean }>
  > = {
    "never taken here": { log: [], digest: true },
    "unknown here": { log: [], digest: false },
    "taken, not sent yet": { log: [taken], digest: true },
    "said not sent": { log: [taken, debrief("gave-up")], digest: true },
    sent: { log: [taken, debrief("submitted")], digest: true },
    "sent, its picks gone": {
      log: [taken, debrief("submitted")],
      digest: false,
    },
    archived: {
      log: [taken, { ...mine("x", DAY), type: "archived", ...ref }],
      digest: true,
    },
    passed: {
      log: [
        {
          ...mine("p", DAY),
          type: "passed",
          ...ref,
          reasons: [],
          note: "",
          voice: [],
        },
      ],
      digest: true,
    },
    "sent through a board": {
      log: [
        {
          ...mine("a", "2026-12-12"),
          type: "applied",
          fingerprint: pick.fingerprint,
          company: pick.posting.company,
          title: pick.posting.title,
          location: "Remote",
          board: "indeed",
          on: "2026-12-12",
          note: "",
          source: "mail",
        },
      ],
      digest: false,
    },
  }
  const heard = (
    id: string,
    event: "interview" | "offer" | "rejected" | "viewed",
    on: string
  ): JobEvent => ({
    ...mine(id, on),
    type: "outcome",
    fingerprint: pick.fingerprint,
    event,
    on,
    note: "",
    source: "mail",
  })
  const outcomeId = "ask"
  /** What was said since, and whether the ask waits still. */
  const SINCE: Readonly<
    Record<string, { log: ReadonlyArray<JobEvent>; waits: boolean }>
  > = {
    nothing: { log: [], waits: true },
    "it was only viewed": {
      log: [heard("v", "viewed", "2026-12-20")],
      waits: true,
    },
    "a rejection before it": {
      log: [heard("r", "rejected", "2026-12-01")],
      waits: true,
    },
    "a rejection after it": {
      log: [heard("r", "rejected", "2026-12-20")],
      waits: false,
    },
    "I answered": {
      log: [
        {
          ...mine("n", "2026-12-20"),
          type: "answered",
          outcomeId,
          answer: "done",
        },
      ],
      waits: false,
    },
    "I took it back": {
      log: [
        { ...mine("w", "2026-12-20"), type: "outcome-withdrawn", outcomeId },
      ],
      waits: false,
    },
    "I took the rejection back": {
      log: [
        heard("r", "rejected", "2026-12-20"),
        {
          ...mine("w", "2026-12-21"),
          type: "outcome-withdrawn",
          outcomeId: "r",
        },
      ],
      waits: true,
    },
    "mail booked it": {
      log: [
        {
          ...mine("s", "2026-12-20"),
          type: "step-settled",
          outcomeId,
          due: "2026-12-22",
          settled: "scheduled",
          evidence: "booking",
          source: "mail",
        },
      ],
      waits: false,
    },
  }
  const cases = Object.keys(JOBS).flatMap((job) =>
    ["2026-12-11", "2026-12-12", "2026-12-13"].flatMap((on) =>
      Object.keys(SINCE).flatMap((since) =>
        [false, true].map((second) => ({ job, on, since, second }))
      )
    )
  )

  it.each(cases)(
    "$job, asked $on, then $since, a second ask: $second",
    ({ job, on, since, second }) => {
      const jobs = createJobsRuntime(
        ports({ now: () => new Date(ASKS_NOW), dayOf: () => TODAY })
      )
      if (JOBS[job].digest) jobs.keeping.fetched([digest(DAY)])
      jobs.keeping.merged(
        [
          ...JOBS[job].log,
          heard(outcomeId, "interview", on),
          ...SINCE[since].log,
          ...(second ? [heard("ask2", "offer", "2026-12-24")] : []),
        ],
        true,
        0
      )
      const asks = asksIn(jobs)
      expect(asks.map((a) => a.id).sort()).toEqual([
        ...(SINCE[since].waits ? [outcomeId] : []),
        ...(second ? ["ask2"] : []),
      ])
      // Its own screen says the same, and each has its job's name.
      const { state } = jobs.getSnapshot()
      const view = briefView(state, outcomeId)
      expect(view.ask !== null && view.step.state === "owed").toBe(
        SINCE[since].waits
      )
      // So does each card its job has in Record (JT3).
      for (const application of applicationsOf(state))
        expect(
          courseOf(state, application, TODAY, dayOf)
            .owed.map((o) => o.id)
            .sort()
        ).toEqual(asks.map((a) => a.id).sort())
      for (const { company, role, step } of asks) {
        // As its posting or its application wrote it; else as the job is known by.
        const isNamed = JOBS[job].digest || job === "sent through a board"
        expect([company, role]).toEqual(
          isNamed
            ? ["Northwind Avionics", "Software Engineer"]
            : ["northwind avionics", "software engineer"]
        )
        expect(["set-up", "decide"]).toContain(step)
      }
    }
  )
})

describe("asksOf", () => {
  it("names a job as its own screen does: its deck's, then the record's", () => {
    const jobs = inbox()
    const redo = (id: string, part: object): void => {
      const { file } = jobs
        .getSnapshot()
        .state.briefs.find((b) => b.file.outcomeId === id)!
      const name = `job-brief-${id}-r2.json`
      jobs.keeping.briefsFetched(
        [{ name, file: JobBriefSchema.parse({ ...file, ...part }) }],
        name,
        []
      )
    }
    redo("mail-18f0000000000005", { company: "Northline", role: null })
    redo("mail-18f0000000000013", { role: "Platform Engineer" })
    const names = (id: string): unknown => {
      const ask = asksIn(jobs).find((a) => a.id === id)
      const view = briefView(jobs.getSnapshot().state, id).names
      expect(view).toEqual({ company: ask?.company, role: ask?.role })
      return [ask?.company, ask?.role]
    }
    expect(names("mail-18f0000000000005")).toEqual([
      "Northline",
      "Backend Engineer",
    ])
    expect(names("mail-18f0000000000013")).toEqual([
      "Stonebridge Services",
      "Platform Engineer",
    ])
    // One known by nothing but its place.
    jobs.keeping.merged(
      [
        {
          id: "mail-x",
          at: ASKS_NOW,
          type: "outcome",
          fingerprint: "-|-|remote",
          event: "reply",
          on: TODAY,
          note: BOARD_NOTICE_NOTES.linkedin ?? "",
          source: "mail",
        },
      ],
      false,
      0
    )
    expect(names("mail-x")).toEqual(["A company not named", null])
    // Its words are behind the board's login, as its notice says.
    expect(asksIn(jobs).find((a) => a.id === "mail-x")?.step).toBe(
      "read-on-board"
    )
  })

  it("puts each ask of the inbox in its own next step, the soonest first", () => {
    expect(asksIn(inbox()).map(said)).toEqual([
      ["Northline Systems", "choose-time", "answer-by 2026-12-30"],
      ["Pine Network", "new-time", "answer-by 2026-12-30"],
      ["Tallgrass Freight", "choose-time", "answer-by 2026-12-31"],
      ["Tallgrass Freight", "take-online", "answer-by 2027-01-02"],
      ["Eastbank Tech", "send-something", "answer-by 2027-01-03"],
      ["Ridge Computing", "decide", "answer-by 2027-01-04"],
      ["Larch Data", "send-back", "answer-by 2027-01-05"],
      ["Juniper Services", "take-online", "answer-by 2027-01-06"],
      ["Harbor Data", "answer", null],
      ["Stonebridge Services", "which-job", null],
      ["Juniper Services", "set-up", null],
    ])
  })

  it("counts each ask once, in Today's order, and drops only the one I answer", () => {
    const jobs = inbox()
    const counts = (): ReadonlyArray<readonly [string, number]> =>
      byConcern(asksIn(jobs)).map((g) => [g.key, g.asks.length])
    expect(counts()).toEqual([
      ["interview", 4],
      ["assessment", 3],
      ["question", 2],
      ["offer", 1],
      ["clarify", 1],
    ])
    // Two asks of one email: answering one leaves the other.
    jobs.answerOutcome("mail-18f0000000000015", { answer: "done" })
    jobs.answerOutcome("mail-18f0000000000008", {
      answer: "no-go",
      reason: "pay",
    })
    expect(counts()).toEqual([
      ["interview", 4],
      ["assessment", 2],
      ["question", 2],
      ["clarify", 1],
    ])
  })

  it("lists an ask once though its posting was picked twice, the longest waiting first", () => {
    const pick = digest("2026-12-20").picks[0]
    const twin = digest("2026-12-21").picks[0]
    const jobs = createJobsRuntime(
      ports({ now: () => new Date(ASKS_NOW), dayOf: () => TODAY })
    )
    jobs.keeping.fetched([digest("2026-12-20"), digest("2026-12-21")])
    for (const [day, { id: pickId, fingerprint }] of [
      ["2026-12-20", pick],
      ["2026-12-21", { ...twin, fingerprint: pick.fingerprint }],
    ] as const) {
      const ref = { day, pickId, fingerprint }
      jobs.record({ type: "taken", ...ref })
      jobs.record({
        type: "debrief",
        ...ref,
        minutes: null,
        friction: null,
        chips: [],
        what: "",
        voice: [],
        result: "submitted",
      })
    }
    const ask = (id: string, on: string): JobEvent => ({
      id,
      at: `${on}T20:00:00Z`,
      type: "outcome",
      fingerprint: pick.fingerprint,
      event: "interview",
      on,
      note: "",
      source: "mail",
    })
    jobs.keeping.merged(
      [ask("mail-1", "2026-12-31"), ask("mail-2", "2026-12-30")],
      false,
      0
    )
    expect(asksIn(jobs).map((a) => a.id)).toEqual(["mail-2", "mail-1"])
  })

  it("reads an older deck's day as theirs, and one with no deck by its event alone", () => {
    const jobs = inbox()
    const id = "mail-18f0000000000005"
    const name = `job-brief-${id}-r2.json`
    jobs.keeping.briefsFetched(
      [{ name, file: { ...sampleBrief(), outcomeId: id } }],
      name,
      []
    )
    const older = asksIn(jobs).find((a) => a.id === id)
    expect(older?.day?.is).toBe("theirs")
    jobs.keeping.merged(
      [
        {
          id: "mail-bare",
          at: "2026-12-29T20:00:00Z",
          type: "outcome",
          fingerprint: "larch data|software engineer|not stated",
          event: "screen",
          on: "2026-12-29",
          note: "",
          source: "mail",
        },
      ],
      false,
      0
    )
    expect(asksIn(jobs).find((a) => a.id === "mail-bare")).toMatchObject({
      step: "what-asked",
      day: null,
    })
  })
})

describe("the day an ask names", () => {
  const dayWith = (part: Partial<Request>): Ask["day"] | undefined => {
    const jobs = inbox()
    const id = "mail-18f0000000000005"
    const deck = jobs
      .getSnapshot()
      .state.briefs.find((b) => b.file.outcomeId === id)?.file
    if (deck?.schema !== "some-ui.job-brief/4") throw new Error("a /4 deck")
    const [request, ...rest] = deck.cards
    const name = `job-brief-${id}-r2.json`
    const file = { ...deck, cards: [{ ...request, ...part }, ...rest] }
    jobs.keeping.briefsFetched(
      [{ name, file: JobBriefSchema.parse(file) }],
      name,
      []
    )
    return asksIn(jobs).find((a) => a.id === id)?.day
  }
  const at = {
    day: "2026-12-31",
    time: "01:00",
    until: null,
    zone: "Europe/London",
  }

  it("is mine, wherever their clock is, and says what it is", () => {
    expect(dayWith({ replyBy: at })).toEqual({
      is: "answer-by",
      day: "2026-12-30",
    })
    expect(dayWith({ replyBy: null, happens: { is: "set", at } })).toEqual({
      is: "set",
      day: "2026-12-30",
    })
    expect(
      dayWith({ replyBy: null, happens: { is: "offered", times: [at] } })
    ).toEqual({ is: "offered", day: "2026-12-30" })
  })

  it("is said as gone by once it is, and by its date past tomorrow", () => {
    const [ask] = asksIn(inbox())
    const when = (is: AskDay["is"], day: string): string =>
      CONCERN_WORDS.when({ ...ask, day: { is, day } }, TODAY)
    expect(when("answer-by", "2026-12-28")).toBe("Answer was due Dec 28")
    expect(when("answer-by", TODAY)).toBe("Answer by today")
    expect(when("set", "2026-12-28")).toBe("Was set for Dec 28")
    expect(when("set", "2026-12-30")).toBe("Set for tomorrow")
    expect(when("offered", "2026-12-28")).toBe("Times offered to Dec 28")
    expect(when("offered", "2027-01-04")).toBe("Times until Jan 4")
    expect(CONCERN_WORDS.when({ ...ask, day: null }, TODAY)).toBe(
      "Asked Dec 29"
    )
  })
})

describe("nextStepOf", () => {
  const base = {
    matched: true,
    event: "reply",
    kind: null,
    request: null,
    via: null,
    board: null,
  } as const

  it("never guesses: a job it can't match, or a screen no deck explains, needs clarifying", () => {
    expect(nextStepOf({ ...base, matched: false, kind: "offer" })).toBe(
      "which-job"
    )
    expect(nextStepOf({ ...base, event: "screen" })).toBe("what-asked")
    expect(nextStepOf({ ...base, event: "interview" })).toBe("set-up")
    expect(nextStepOf({ ...base, event: "offer" })).toBe("decide")
    expect(nextStepOf(base)).toBe("answer")
    expect(nextStepOf({ ...base, board: "linkedin" })).toBe("read-on-board")
    expect(nextStepOf({ ...base, kind: "assessment" })).toBe("see-task")
  })

  it("tells a time that is set from times to choose among", () => {
    const deck = inbox().getSnapshot().state.briefs[0].file.cards[0]
    if (!("happens" in deck)) throw new Error("a /4 deck")
    const at = { day: "2026-12-30", time: null, until: null, zone: null }
    const step = (happens: typeof deck.happens): string =>
      nextStepOf({
        ...base,
        kind: "interview",
        request: { ...deck, happens, replaces: null },
      })
    expect(step({ is: "set", at })).toBe("confirm-time")
    expect(step({ is: "offered", times: [at] })).toBe("choose-time")
    expect(step(null)).toBe("set-up")
    expect(
      nextStepOf({
        ...base,
        kind: "interview",
        request: { ...deck, happens: null, replaces: "mail-1" },
      })
    ).toBe("new-time")
    // One moved to a time they set asks me to confirm it, not to choose.
    expect(
      nextStepOf({
        ...base,
        kind: "interview",
        request: { ...deck, happens: { is: "set", at }, replaces: "mail-1" },
      })
    ).toBe("confirm-time")
  })
})

describe("a tap on a row", () => {
  const asks = asksIn(inbox())
  const concern = (key: string): Parameters<typeof opensConcern>[0] =>
    byConcern(asks).find((g) => g.key === key)!

  it("passes by a level with one choice, and never the ask", () => {
    expect(opensConcern(concern("interview"))).toBe("concern:interview")
    expect(opensConcern(concern("offer"))).toBe("ask:mail-18f0000000000008")
    const steps = byStep(asks, "interview")
    expect(steps.map((g) => [g.key, opensStep(g)])).toEqual([
      ["choose-time", "step:choose-time"],
      ["new-time", "ask:mail-18f0000000000009"],
      ["set-up", "ask:mail-18f0000000000015-a2"],
    ])
    // One next step, two jobs: straight to the choice of job.
    const [choose] = steps
    expect(opensConcern({ key: "interview", asks: choose.asks })).toBe(
      "step:choose-time"
    )
  })

  it("leads where its page says", () => {
    expect(
      (["concern:offer", "step:decide", "ask:mail-1-a2"] as const).map(wayTo)
    ).toEqual([
      { search: { concern: "offer" } },
      { search: { step: "decide" } },
      { ask: "mail-1-a2" },
    ])
  })
})

describe("a level", () => {
  it("is read from the address, a step over its concern, and from nothing else", () => {
    const at = (search: Record<string, unknown>): Level =>
      levelOf(levelSearch(search))
    expect(at({})).toEqual({ at: "concerns" })
    expect(at({ concern: "offer" })).toEqual({ at: "steps", concern: "offer" })
    expect(at({ concern: "offer", step: "decide" })).toEqual({
      at: "asks",
      step: "decide",
    })
    expect(at({ concern: "offers", step: "toString" })).toEqual({
      at: "concerns",
    })
  })
})

describe("JT2: what Today has shown", () => {
  const all = asksIn(inbox())
  const levels: ReadonlyArray<Level> = [
    { at: "concerns" },
    { at: "steps", concern: "interview" },
    { at: "asks", step: "choose-time" },
    { at: "asks", step: "decide" },
  ]

  /** A number below `n`, the next of a fixed sequence. */
  const dice = (seed: number): ((n: number) => number) => {
    let x = seed
    return (n) => {
      x = (x * 48_271) % 2_147_483_647
      return x % n
    }
  }

  it("lists what I had let go with the rest once a list is up again", () => {
    const [offer] = asksAt(all, { at: "asks", step: "decide" })
    const [time] = asksAt(all, { at: "asks", step: "choose-time" })
    const quiet = letGo(opened([]), [time])
    expect(tidings(quiet, [time])).toEqual({ fresh: 0, putOff: 1 })
    const decide = { at: "asks", step: "decide" } as const
    const { listed } = followed(quiet, [time, offer], decide)
    expect(listed).toEqual([time, offer])
  })

  it("loses no ask, in any order of what comes, goes, is let go and is looked at", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const roll = dice(seed)
      // Half open with none waiting: the picks up.
      let asks = seed % 2 === 0 ? [] : all.filter(() => roll(3) === 0)
      let level = levels[0]
      let listing = opened(asks)
      for (let n = 0; n < 25; n += 1) {
        const was = listing.listed
        const act = roll(5)
        if (act === 0) level = levels[roll(levels.length)]
        else if (act === 1) listing = letGo(listing, asks)
        else if (act === 2) {
          listing = opened(asks)
          level = levels[0]
        } else {
          const one = all[roll(all.length)]
          asks = asks.includes(one)
            ? asks.filter((a) => a !== one)
            : [...asks, one]
        }
        listing = followed(listing, asks, level)
        expect(followed(listing, asks, level)).toBe(listing)
        const { fresh, putOff } = tidings(listing, asks)
        const ids = listing.listed.map((a) => a.id)
        expect(new Set(ids).size).toBe(ids.length)
        expect(listing.listed.every((a) => asks.includes(a))).toBe(true)
        expect(ids.length + fresh + putOff).toBe(asks.length)
        // Nothing is only at the foot while a list is up, where no foot shows.
        if (ids.length > 0) expect(putOff).toBe(0)
        // A list that stands gains a row only where it had none, or by my tap.
        if (act !== 2) {
          const stay = was.filter((a) => asks.includes(a))
          expect(listing.listed.slice(0, stay.length)).toEqual(stay)
          const kept = asksAt(was, level).filter((a) => asks.includes(a))
          if (kept.length > 0 && act !== 1)
            expect(asksAt(listing.listed, level)).toEqual(kept)
        }
      }
    }
  })
})

describe("isNear", () => {
  it("is today, tomorrow and what went by, not the day after", () => {
    const near = (day: string): boolean => isNear({ is: "set", day }, TODAY)
    expect(["2026-12-20", TODAY, "2026-12-30", "2026-12-31"].map(near)).toEqual(
      [true, true, true, false]
    )
  })
})
