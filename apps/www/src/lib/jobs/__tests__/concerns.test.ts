/**
 * Today's concerns (JC4, #4552) over the fictional inbox: each ask that waits
 * on me is in exactly one concern and one next step, by what its message says
 * and never by a guess, and answering one touches no other.
 */
import type { Request, When } from "@some-ui/job-desk"
import { BOARD_NOTICE_NOTES, JobBriefSchema } from "@some-ui/job-desk"
import { sampleBrief } from "@some-ui/job-desk/sample"
import { describe, expect, it } from "vitest"

import { ASKS_NOW, REPLACED, seedRequests } from "@/test-support/jobs-asks"
import { booked, briefView, goingBriefs } from "@/lib/jobs/briefs"
import { CONCERN_WORDS } from "@/lib/jobs/concern-words"
import type { Ask, AskDay, Level } from "@/lib/jobs/concerns"
import {
  asksAt,
  asksOf,
  byConcern,
  byStep,
  byWork,
  isNear,
  levelOf,
  levelSearch,
  newOf,
  nextStepOf,
  opensConcern,
  opensStep,
  opensWork,
  wayTo,
} from "@/lib/jobs/concerns"
import {
  applicationsOf,
  courseOf,
  savedForLater,
  standingAnswers,
} from "@/lib/jobs/course"
import { decisionsFile } from "@/lib/jobs/files"
import type { JobEvent } from "@/lib/jobs/model"
import { createJobsRuntime } from "@/lib/jobs/runtime"
import { EventSchema } from "@/lib/jobs/stored"
import { followed, letGo, opened, tidings } from "@/lib/jobs/today-list"
import { askOwner } from "@/lib/jobs/voice-forms"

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
): ReadonlyArray<Ask> =>
  asksOf(jobs.getSnapshot().state, jobs.getSnapshot().drafts, TODAY)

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
      const view = briefView(state, outcomeId, TODAY)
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

/** The ask replaced, as a reply that matched no job. */
const UNMATCHED: JobEvent = {
  id: REPLACED.id,
  at: REPLACED.at,
  type: "mail-waiting",
  company: "Pine Network",
  event: "interview",
  on: "2026-12-20",
  note: "",
  source: "mail",
}

describe("an ask a later email took the place of (#4555, gate 4)", () => {
  const [old, now] = [REPLACED.id, "mail-18f0000000000009"]
  it("waits on me no more, nor is booked, and leads to the one that did", () => {
    const jobs = inbox()
    const before = asksIn(jobs)
    jobs.keeping.merged([REPLACED], false, 0)
    expect(asksIn(jobs)).toEqual(before)
    const { state } = jobs.getSnapshot()
    const owed = applicationsOf(state).flatMap((a) =>
      courseOf(state, a, TODAY, dayOf).owed.map((o) => o.id)
    )
    expect(owed).toContain(now)
    expect(owed).not.toContain(old)
    expect(briefView(state, old, TODAY).replacedBy).toBe(now)
    expect(briefView(state, now, TODAY).replacedBy).toBeNull()
    // Though I had said I booked it before then, with a day or none.
    for (const answer of [
      { answer: "scheduled" },
      { answer: "scheduled", on: "2026-12-30" },
    ] as const) {
      const early = inbox()
      early.keeping.merged(
        [
          REPLACED,
          {
            id: "a1",
            at: "2026-12-21T18:00:00Z",
            type: "answered",
            outcomeId: old,
            ...answer,
          },
        ],
        false,
        0
      )
      const { state: said } = early.getSnapshot()
      expect(booked(said, TODAY)).toEqual([])
      expect(asksIn(early)).toEqual(before)
    }
    // Answering the later one brings the first back nowhere.
    jobs.answerOutcome(now, { answer: "no-go", reason: "timing" })
    expect(asksIn(jobs)).toHaveLength(before.length - 1)
    expect(booked(jobs.getSnapshot().state, TODAY)).toEqual([])
  })

  it("JT5: says what it takes the place of, and the time that had, never one that still stands", () => {
    const older = "mail-18f0000000000000"
    const twin = "mail-18f0000000000099"
    const zone = "America/Los_Angeles"
    const at = { day: "2026-12-30", time: "11:00", until: null, zone }
    const first = { day: "2026-12-28", time: "09:00", until: null, zone }
    // A time the later one offers.
    const offered = { day: "2026-12-30", time: "15:00", until: null, zone }
    const alone = (day: string): When => ({
      day,
      time: null,
      until: null,
      zone: null,
    })
    const [BEFORE, SINCE] = ["2026-12-21T18:00:00Z", "2026-12-29T23:00:00Z"]
    const mailed = (id: string, sent: string, when: When): JobEvent =>
      EventSchema.parse({
        id: `booking-${id}-18f0000000000098`,
        at: sent,
        type: "step-booking",
        outcomeId: id,
        source: "mail",
        says: "booked",
        appointment: { at: when, mode: "video", join: null, place: null },
      })
    const mine = (sent: string, on?: string): JobEvent => ({
      id: "a1",
      at: sent,
      type: "answered",
      outcomeId: old,
      answer: "scheduled",
      ...(on === undefined ? {} : { on }),
    })
    const asked = (id: string, part: object = {}): JobEvent =>
      EventSchema.parse({ ...REPLACED, id, ...part })
    type Decks = Readonly<Record<string, Partial<Request>>>
    /** The record with `log` and a deck for each of `decks`, made from the later one's. */
    const viewOf = (
      log: ReadonlyArray<JobEvent>,
      decks: Decks = {},
      id: string = now
    ): unknown => {
      const jobs = inbox()
      jobs.keeping.merged(log, false, 0)
      const deck = jobs
        .getSnapshot()
        .state.briefs.find((b) => b.file.outcomeId === now)?.file
      if (deck?.schema !== "some-ui.job-brief/4") throw new Error("a /4 deck")
      const [request, ...rest] = deck.cards
      const files = Object.entries(decks).map(([of, part]) => ({
        name: `job-brief-${of}.json`,
        file: JobBriefSchema.parse({
          ...deck,
          outcomeId: of,
          cards: [{ ...request, replaces: null, ...part }, ...rest],
        }),
      }))
      jobs.keeping.briefsFetched(files, files.at(-1)?.name ?? "", [])
      return briefView(jobs.getSnapshot().state, id, TODAY).insteadOf
    }
    const set = (when: When): Partial<Request> => ({
      happens: { is: "set", at: when },
    })
    const again = { how: "again", at: null }
    const moved = (when: When): object => ({ how: "moved", at: when })
    const done: JobEvent = {
      id: "a1",
      at: BEFORE,
      type: "answered",
      outcomeId: old,
      answer: "done",
    }
    const cases: ReadonlyArray<
      readonly [string, ReadonlyArray<JobEvent>, Decks, unknown]
    > = [
      ["never had it", [], {}, again],
      ["has no time of it", [REPLACED], {}, again],
      ["has my mail's", [REPLACED, mailed(old, BEFORE, at)], {}, moved(at)],
      [
        "has a day I said",
        [REPLACED, mine(BEFORE, first.day)],
        {},
        moved(alone(first.day)),
      ],
      ["has my word and no day", [REPLACED, mine(BEFORE)], {}, again],
      [
        "has my day and my mail's",
        [REPLACED, mine(BEFORE, "2026-12-31"), mailed(old, BEFORE, at)],
        {},
        moved(at),
      ],
      [
        "has my day over its deck's",
        [REPLACED, mine(BEFORE, first.day)],
        { [old]: set(at) },
        moved(alone(first.day)),
      ],
      ["has its deck's", [REPLACED], { [old]: set(at) }, moved(at)],
      [
        "has only times it offered",
        [REPLACED],
        { [old]: { happens: { is: "offered", times: [at] } } },
        again,
      ],
      ["has it done", [REPLACED, done], { [old]: set(at) }, again],
      ["has it booked since", [REPLACED, mailed(old, SINCE, at)], {}, null],
      ["has it said booked since", [REPLACED, mine(SINCE, at.day)], {}, null],
      [
        "has another job's under that id",
        [asked(old, { fingerprint: "another|job|remote" })],
        { [old]: set(at) },
        null,
      ],
      // A time it offers again isn't off, nor may be a day that has one.
      [
        "has the time it offers again",
        [REPLACED, mailed(old, BEFORE, offered)],
        {},
        again,
      ],
      ["has a day it offers", [REPLACED, mine(BEFORE, offered.day)], {}, again],
      [
        "has the time my mail books for this one",
        [REPLACED, mailed(old, BEFORE, at), mailed(now, SINCE, at)],
        {},
        again,
      ],
      // Another kind of step.
      [
        "has a call of it",
        [asked(old, { event: "screen" }), mailed(old, BEFORE, at)],
        {},
        { how: "other", at },
      ],
      [
        "has a test of it",
        [REPLACED],
        { [old]: { ...set(at), kind: "assessment" } },
        { how: "other", at },
      ],
      // Moved more than once: the last time they had set.
      [
        "has two before it, each with a time",
        [asked(older, { at: "2026-12-19T18:00:00Z" }), REPLACED],
        { [older]: set(first), [old]: { ...set(at), replaces: older } },
        moved(at),
      ],
      [
        "has two before it, the first alone with a time",
        [asked(older, { at: "2026-12-19T18:00:00Z" }), REPLACED],
        { [older]: set(first), [old]: { happens: null, replaces: older } },
        moved(first),
      ],
      [
        "has two before it, the second booked since",
        [
          asked(older, { at: "2026-12-19T18:00:00Z" }),
          REPLACED,
          mailed(old, SINCE, at),
        ],
        { [older]: set(first), [old]: { replaces: older } },
        null,
      ],
    ]
    expect(cases.map(([has, log, decks]) => [has, viewOf(log, decks)])).toEqual(
      cases.map(([has, , , says]) => [has, says])
    )
    // Two that both take its place each say so; it takes no one's.
    const both = [REPLACED, asked(twin, { at: "2026-12-29T22:00:00Z" })]
    const decks = {
      [old]: set(at),
      [twin]: { happens: null, replaces: old },
    }
    expect(viewOf(both, decks)).toEqual(moved(at))
    expect(viewOf(both, decks, twin)).toEqual(moved(at))
    expect(viewOf(both, decks, old)).toBeNull()
    // Though another job's ask, which names it by mistake, says nothing of it.
    expect(
      viewOf(
        [
          REPLACED,
          asked(twin, {
            at: "2026-12-29T22:00:00Z",
            fingerprint: "another|job|remote",
          }),
        ],
        decks,
        twin
      )
    ).toBeNull()
    // The first of two, booked since the last came, still stands.
    expect(
      viewOf(
        [
          asked(older, { at: "2026-12-19T18:00:00Z" }),
          REPLACED,
          mailed(older, SINCE, first),
        ],
        { [old]: { happens: null, replaces: older } }
      )
    ).toEqual(again)
  })

  it("waits again once I take the later one back, and a reply no job matched goes by the same", () => {
    const jobs = inbox()
    jobs.keeping.merged(
      [
        REPLACED,
        {
          id: "w1",
          at: "2026-12-29T19:00:00Z",
          type: "outcome-withdrawn",
          outcomeId: now,
        },
      ],
      false,
      0
    )
    expect(asksIn(jobs).map((a) => a.id)).toContain(old)
    const unmatched = inbox()
    const before = asksIn(unmatched)
    unmatched.keeping.merged([UNMATCHED], false, 0)
    expect(asksIn(unmatched)).toEqual(before)
  })

  it("leaves the later one in its stead, though its job isn't listed here", () => {
    const { log, briefs } = inbox().getSnapshot().state
    const job = REPLACED.type === "outcome" ? REPLACED.fingerprint : ""
    const waiting = (withJob: boolean): ReadonlyArray<string> => {
      const jobs = createJobsRuntime(
        ports({ now: () => new Date(ASKS_NOW), dayOf: () => TODAY })
      )
      jobs.keeping.merged(
        [
          ...log.filter(
            (e) => withJob || e.type !== "applied" || e.fingerprint !== job
          ),
          UNMATCHED,
        ],
        false,
        0
      )
      jobs.keeping.briefsFetched([...briefs], "", [])
      return asksIn(jobs)
        .map((a) => a.id)
        .filter((id) => id === old || id === now)
    }
    expect(waiting(true)).toEqual([now])
    expect(waiting(false)).toEqual([now])
  })

  it("is coming up again once booked after the later one was sent, never off with no word", () => {
    const up = (at: string, says: "booked" | "cancelled"): unknown => {
      const jobs = inbox()
      const deck = jobs
        .getSnapshot()
        .state.briefs.find((b) => b.file.outcomeId === now)?.file
      if (deck?.schema !== "some-ui.job-brief/4") throw new Error("a /4 deck")
      const [request, ...rest] = deck.cards
      const name = `job-brief-${old}.json`
      jobs.keeping.briefsFetched(
        [
          {
            name,
            file: JobBriefSchema.parse({
              ...deck,
              outcomeId: old,
              cards: [{ ...request, replaces: null }, ...rest],
            }),
          },
        ],
        name,
        []
      )
      const day = { day: "2026-12-31", time: null, until: null, zone: null }
      const booking = {
        id: `booking-${old}-18f0000000000099`,
        at,
        type: "step-booking",
        outcomeId: old,
        source: "mail",
      } as const
      jobs.keeping.merged(
        [
          REPLACED,
          says === "cancelled"
            ? { ...booking, says }
            : {
                ...booking,
                says,
                appointment: { at: day, mode: null, join: null, place: null },
              },
        ],
        false,
        0
      )
      const { state } = jobs.getSnapshot()
      return [
        booked(state, TODAY).map((b) => b.outcomeId),
        goingBriefs(state, [old, now], TODAY),
      ]
    }
    const sent = inbox()
      .getSnapshot()
      .state.log.find((e) => e.id === now)!.at
    const [before, after] = [-1, 1].map((h) =>
      new Date(Date.parse(sent) + h * 3_600_000).toISOString()
    )
    expect(up(before, "booked")).toEqual([[], []])
    expect(up(after, "booked")).toEqual([[old], [old]])
    // Calling off what was already moved is no news.
    expect(up(after, "cancelled")).toEqual([[], []])
  })

  it("goes by the deck that stands, and never for one of another job", () => {
    const replacing = (
      part: Partial<Request>,
      earlier: JobEvent = REPLACED
    ): ReadonlyArray<string> => {
      const jobs = inbox()
      jobs.keeping.merged([earlier], false, 0)
      const deck = jobs
        .getSnapshot()
        .state.briefs.find((b) => b.file.outcomeId === now)?.file
      if (deck?.schema !== "some-ui.job-brief/4") throw new Error("a /4 deck")
      const [request, ...rest] = deck.cards
      const name = `job-brief-${now}-r2.json`
      const file = { ...deck, cards: [{ ...request, ...part }, ...rest] }
      jobs.keeping.briefsFetched(
        [{ name, file: JobBriefSchema.parse(file) }],
        name,
        []
      )
      return asksIn(jobs)
        .map((a) => a.id)
        .filter((id) => id === old || id === now)
        .sort()
    }
    expect(replacing({})).toEqual([now])
    // Corrected: it takes no one's place after all.
    expect(replacing({ replaces: null })).toEqual([old, now])
    const elsewhere = { ...REPLACED, fingerprint: "acme|analyst|remote" }
    expect(replacing({}, elsewhere)).toEqual([old, now])
  })

  it("says so when they call off what they booked after the later one was sent", () => {
    const jobs = inbox()
    const said = (n: number, at: string): object => ({
      id: `booking-${old}-18f000000000009${String(n)}`,
      at,
      type: "step-booking",
      outcomeId: old,
      source: "mail",
    })
    const day = { day: "2026-12-31", time: null, until: null, zone: null }
    const events = [
      REPLACED,
      {
        ...said(1, "2026-12-29T20:00:00Z"),
        says: "booked",
        appointment: { at: day, mode: null, join: null, place: null },
      },
      { ...said(2, "2026-12-29T21:00:00Z"), says: "cancelled" },
    ].map((e) => EventSchema.parse(e))
    jobs.keeping.merged(events, false, 0)
    const { state } = jobs.getSnapshot()
    expect(booked(state, TODAY).map((b) => [b.outcomeId, b.standing])).toEqual([
      [old, "called-off"],
    ])
  })

  it("still comes up when I say so after the later one was sent", () => {
    const jobs = inbox()
    const said = {
      id: "a1",
      at: "2026-12-29T20:00:00Z",
      type: "answered",
      outcomeId: old,
      answer: "scheduled",
    } as const
    jobs.keeping.merged([REPLACED, said], false, 0)
    const { state } = jobs.getSnapshot()
    expect(booked(state, TODAY).map((b) => b.outcomeId)).toEqual([old])
    // With no day, it waits for one among my own work too.
    const mine = asksIn(jobs).find((a) => a.id === old)
    expect(mine?.at).toBe("awaiting")
  })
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
      const view = briefView(jobs.getSnapshot().state, id, TODAY).names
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
      ["Pine Network", "new-time", "answer-by 2026-12-30"],
      ["Northline Systems", "choose-time", "answer-by 2026-12-30"],
      ["Tallgrass Freight", "choose-time", "answer-by 2026-12-31"],
      ["Tallgrass Freight", "take-online", "answer-by 2027-01-02"],
      ["Eastbank Tech", "send-something", "answer-by 2027-01-03"],
      ["Ridge Computing", "decide", "answer-by 2027-01-04"],
      ["Larch Data", "send-back", "answer-by 2027-01-05"],
      ["Juniper Services", "take-online", "answer-by 2027-01-06"],
      ["Harbor Data", "answer", null],
      ["Stonebridge Services", "read-on-board", null],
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
      ["question", 3],
      ["offer", 1],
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
      ["question", 3],
    ])
  })

  it("moves an ask I began, put aside or booked with no day to my work, out of every concern", () => {
    const jobs = inbox()
    const TIMES = "mail-18f0000000000005"
    const OFFER = "mail-18f0000000000008"
    const PINE = "mail-18f0000000000009"
    const TEST = "mail-18f0000000000004"
    const work = (): unknown =>
      byWork(asksIn(jobs)).map((g) => [g.key, g.asks.map((a) => a.id)])
    const total = newOf(asksIn(jobs)).length
    jobs.draft(askOwner(TIMES), {
      form: "ask",
      open: null,
      day: "",
      note: "",
      wholeJob: false,
      openedOn: TODAY,
      asks: null,
    })
    expect(jobs.answerOutcome(OFFER, { answer: "later" })).toBe(true)
    jobs.answerOutcome(PINE, { answer: "scheduled" })
    // A test I set myself to do is no booking to confirm.
    jobs.answerOutcome(TEST, { answer: "scheduled" })
    expect(work()).toEqual([
      ["started", [TIMES]],
      ["later", [OFFER]],
      ["awaiting", [PINE]],
    ])
    expect(newOf(asksIn(jobs))).toHaveLength(total - 4)
    expect(byConcern(asksIn(jobs)).map((g) => g.key)).not.toContain("offer")
    expect(opensWork(byWork(asksIn(jobs))[1])).toBe(`ask:${OFFER}`)
    // Their word of the day takes it to what is coming up.
    jobs.keeping.merged(
      [
        {
          id: `booking-${PINE}-18f0000000000099`,
          at: "2026-12-30T01:00:00Z",
          type: "step-booking",
          outcomeId: PINE,
          source: "mail",
          says: "booked",
          appointment: {
            at: {
              day: "2026-12-31",
              time: "10:00",
              until: null,
              zone: "America/Los_Angeles",
            },
            mode: null,
            join: null,
            place: null,
          },
        },
      ],
      false,
      0
    )
    expect(asksIn(jobs).some((a) => a.id === PINE)).toBe(false)
    expect(
      booked(jobs.getSnapshot().state, TODAY).find((b) => b.outcomeId === PINE)
        ?.on
    ).toBe("2026-12-31")
    // Answered, it leaves, and its draft with it.
    jobs.answerOutcome(TIMES, { answer: "done" })
    jobs.answerOutcome(OFFER, { answer: "no-go", reason: "pay" })
    expect(work()).toEqual([])
    expect(jobs.getSnapshot().drafts).toEqual({})
  })

  it("awaits no day of a job that ended, and offers later only on what waits", () => {
    const jobs = inbox()
    const PINE = "mail-18f0000000000009"
    jobs.answerOutcome(PINE, { answer: "scheduled" })
    // One that matched no job may be put aside too.
    expect(
      jobs.answerOutcome("mail-18f0000000000013", { answer: "later" })
    ).toBe(true)
    const ended = (id: string, fingerprint: string): JobEvent => ({
      id,
      at: "2026-12-29T23:30:00Z",
      type: "outcome",
      fingerprint,
      event: "rejected",
      on: TODAY,
      note: "",
      source: "mail",
    })
    jobs.keeping.merged(
      [
        ended("r1", "pine network|infrastructure engineer|not stated"),
        ended("r2", "ridge computing|systems software engineer|not stated"),
      ],
      false,
      0
    )
    expect(asksIn(jobs).filter((a) => a.at === "awaiting")).toEqual([])
    expect(
      jobs.answerOutcome("mail-18f0000000000008", { answer: "later" })
    ).toBe(false)
  })

  it("keeps what I began on one I put aside, across a relaunch", () => {
    const given = ports({ now: () => new Date(ASKS_NOW), dayOf: () => TODAY })
    const jobs = createJobsRuntime(given)
    seedRequests(jobs)
    const id = "mail-18f0000000000008"
    const draft = {
      form: "ask",
      open: "no-go",
      day: "",
      note: "Too low",
      wholeJob: false,
      openedOn: null,
      asks: null,
    } as const
    jobs.draft(askOwner(id), draft)
    jobs.answerOutcome(id, { answer: "later" })
    expect(asksIn(jobs).find((a) => a.id === id)?.at).toBe("later")
    const again = createJobsRuntime(given)
    expect(again.getSnapshot().drafts).toEqual({ [askOwner(id)]: draft })
    // Whatever I had begun.
    const more = {
      ...draft,
      open: "scheduled",
      day: "2026-12-31",
      wholeJob: true,
      openedOn: "2026-12-29",
      asks: null,
    } as const
    again.draft(askOwner(id), more)
    expect(createJobsRuntime(given).getSnapshot().drafts).toEqual({
      [askOwner(id)]: more,
    })
  })

  it('lets no "later" stand over an answer, whichever came first, nor any file say it', () => {
    const id = "mail-18f0000000000008"
    const at = (n: number): string => `2026-12-29T23:0${String(n)}:00Z`
    const later: JobEvent = {
      id: "l1",
      at: at(1),
      type: "answered",
      outcomeId: id,
      answer: "later",
    }
    const no: JobEvent = {
      id: "n1",
      at: at(2),
      type: "answered",
      outcomeId: id,
      answer: "no-go",
      reason: "pay",
    }
    for (const log of [
      [later, no],
      [{ ...no, at: at(0) }, later],
    ]) {
      const jobs = inbox()
      jobs.keeping.merged(log, false, 0)
      const { state } = jobs.getSnapshot()
      expect(asksIn(jobs).some((a) => a.id === id)).toBe(false)
      expect(standingAnswers(state.log).get(id)?.answer).toBe("no-go")
      expect(savedForLater(state.log).size).toBe(0)
      // Offered on none that has an answer.
      expect(jobs.answerOutcome(id, { answer: "later" })).toBe(false)
    }
    const jobs = inbox()
    expect(jobs.answerOutcome(id, { answer: "later" }, "words")).toBe(false)
    jobs.answerOutcome(id, { answer: "later" })
    const { state } = jobs.getSnapshot()
    expect(decisionsFile(state, TODAY, ASKS_NOW)).toBeNull()
    expect(EventSchema.parse(state.log.at(-1))).toMatchObject({
      answer: "later",
    })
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
    const { state, drafts } = jobs.getSnapshot()
    const older = asksOf(state, drafts, "2026-12-10").find((a) => a.id === id)
    expect(older?.day).toMatchObject({ is: "theirs", minutes: null })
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
  const TIMES = "mail-18f0000000000005"
  /** Gives `id`'s ask on `jobs` other facts, by a deck written again. */
  const rewrite = (
    jobs: ReturnType<typeof inbox>,
    id: string,
    part: Partial<Request>
  ): void => {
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
  }
  const dayWith = (part: Partial<Request>): Ask["day"] | undefined => {
    const jobs = inbox()
    rewrite(jobs, TIMES, part)
    return asksIn(jobs).find((a) => a.id === TIMES)?.day
  }
  const whenOf = (
    day: string,
    time: string | null,
    zone: string | null
  ): When =>
    time === null
      ? { day, time, until: null, zone: null }
      : { day, time, until: null, zone }
  /** The order of two asks, `a` having come first, by the day each names to answer by. */
  const orderOf = (a: When | null, b: When | null): ReadonlyArray<string> => {
    const jobs = inbox()
    const names = new Map([
      ["mail-18f0000000000004", "a"],
      [TIMES, "b"],
    ])
    for (const [id, name] of names)
      rewrite(jobs, id, { replyBy: name === "a" ? a : b, happens: null })
    return asksIn(jobs).flatMap(({ id }) => names.get(id) ?? [])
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
      minutes: 17 * 60,
    })
    expect(dayWith({ replyBy: null, happens: { is: "set", at } })).toEqual({
      is: "set",
      day: "2026-12-30",
      minutes: 17 * 60,
    })
    expect(
      dayWith({ replyBy: null, happens: { is: "offered", times: [at] } })
    ).toEqual({ is: "offered", day: "2026-12-30", minutes: 17 * 60 })
  })

  it("is the one it is set for, with its time, once I say I booked it and no day", () => {
    const jobs = inbox()
    rewrite(jobs, TIMES, { happens: { is: "set", at } })
    jobs.answerOutcome(TIMES, { answer: "scheduled" })
    expect(asksIn(jobs).find((a) => a.id === TIMES)).toMatchObject({
      at: "awaiting",
      day: { is: "set", day: "2026-12-30", minutes: 17 * 60 },
    })
  })

  it("is over when the last of the times they offer is, and a window at its end", () => {
    const zone = "America/Los_Angeles"
    const [early, late] = [
      { day: "2026-12-30", time: "09:00", until: null, zone },
      { day: "2026-12-30", time: "13:00", until: "16:00", zone },
    ]
    for (const times of [
      [early, late],
      [late, early],
    ])
      expect(
        dayWith({ replyBy: null, happens: { is: "offered", times } })
      ).toEqual({ is: "offered", day: "2026-12-30", minutes: 16 * 60 })
    expect(dayWith({ replyBy: late })?.minutes).toBe(16 * 60)
    // Said on the day it closes, not the next.
    expect(dayWith({ replyBy: { ...late, until: "24:00" } })).toEqual({
      is: "answer-by",
      day: "2026-12-30",
      minutes: 24 * 60 - 1,
    })
    // One it is set for, by its start.
    expect(
      dayWith({ replyBy: null, happens: { is: "set", at: late } })?.minutes
    ).toBe(13 * 60)
  })

  it("JT4: comes in the order it needs me, over every two asks of a day, a time, a zone and the order they came", () => {
    // Each as the email gives it, in the order it needs me; those on one line are equal.
    const ORDER: ReadonlyArray<ReadonlyArray<When | null>> = [
      [whenOf("2026-12-30", "00:00", "America/Los_Angeles")],
      // Noon here, by three clocks.
      [
        whenOf("2026-12-30", "12:00", "America/Los_Angeles"),
        whenOf("2026-12-30", "15:00", "America/New_York"),
        whenOf("2026-12-31", "05:00", "Asia/Seoul"),
      ],
      [whenOf("2026-12-30", "17:00", "America/Los_Angeles")],
      // A day alone, a time whose zone it leaves out, and one none knows.
      [
        whenOf("2026-12-30", null, null),
        whenOf("2026-12-30", "09:00", null),
        whenOf("2026-12-30", "09:00", "Mars/Base"),
      ],
      [whenOf("2026-12-31", "00:00", "America/Los_Angeles")],
      [null],
    ]
    const all = ORDER.flatMap((line, at) => line.map((when) => ({ at, when })))
    const pairs = all.flatMap((a) => all.map((b) => [a, b] as const))
    const wrong = pairs.filter(([first, second]) => {
      const ids = orderOf(first.when, second.when)
      // Equals keep the order they came in: the first here came first.
      return (ids[0] === "a") !== first.at <= second.at
    })
    expect(pairs).toHaveLength(100)
    expect(wrong).toEqual([])
  })

  it("is said as gone by once it is, and by its date past tomorrow", () => {
    const [ask] = asksIn(inbox())
    const when = (
      is: AskDay["is"],
      day: string,
      minutes: number | null = null
    ): string =>
      CONCERN_WORDS.when({ ...ask, day: { is, day, minutes } }, TODAY)
    expect(when("answer-by", "2026-12-28")).toBe("Answer was due Dec 28")
    expect(when("answer-by", TODAY)).toBe("Answer by today")
    expect(when("answer-by", "2026-12-30", 12 * 60)).toBe(
      "Answer by tomorrow, 12:00 PM"
    )
    expect(when("answer-by", "2026-12-31", 0)).toBe(
      "Answer by Dec 31, 12:00 AM"
    )
    expect(when("offered", "2027-01-04", 13 * 60)).toBe(
      "Times until Jan 4, 1:00 PM"
    )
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
    message: "unread",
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
    const pasted = { ...base, matched: false, board: "indeed" } as const
    expect(nextStepOf({ ...pasted, message: "asked" })).toBe("draft-coming")
    expect(nextStepOf({ ...pasted, message: "drafted" })).toBe("send-draft")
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
      (
        ["concern:offer", "step:decide", "work:later", "ask:mail-1-a2"] as const
      ).map(wayTo)
    ).toEqual([
      { search: { concern: "offer" } },
      { search: { step: "decide" } },
      { search: { work: "later" } },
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
    expect(at({ work: "later" })).toEqual({ at: "work", work: "later" })
    expect(at({ concern: "offers", step: "toString", work: "x" })).toEqual({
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
    const { listed } = followed(quiet, [time, offer], decide, new Set())
    expect(listed).toEqual([time, offer])
  })

  it("loses no ask, in any order of what comes, goes, is let go and is looked at", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const roll = dice(seed)
      // Half open with none waiting: the picks up.
      let asks = seed % 2 === 0 ? [] : all.filter(() => roll(3) === 0)
      let level = levels[0]
      let listing = opened(asks)
      const mine = new Set<string>()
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
          if (asks.includes(one)) {
            asks = asks.filter((a) => a !== one)
            // I answered it, or my mail settled it.
            if (roll(2) === 0) mine.add(one.id)
          } else {
            asks = [...asks, one]
            mine.delete(one.id)
          }
        }
        listing = followed(listing, asks, level, mine)
        expect(followed(listing, asks, level, mine)).toBe(listing)
        const { fresh, putOff } = tidings(listing, asks)
        const ids = listing.listed.map((a) => a.id)
        expect(new Set(ids).size).toBe(ids.length)
        expect(ids.some((id) => mine.has(id))).toBe(false)
        const waiting = listing.listed.filter((a) => asks.includes(a)).length
        expect(waiting + fresh + putOff).toBe(asks.length)
        // Nothing is only at the foot while a list is up, where no foot shows.
        if (ids.length > 0) expect(putOff).toBe(0)
        // A list that stands gains a row only where it had none, or by my tap.
        if (act !== 2) {
          const stay = was.filter((a) => !mine.has(a.id))
          expect(listing.listed.slice(0, stay.length)).toEqual(stay)
          const kept = asksAt(was, level).filter((a) => !mine.has(a.id))
          if (kept.length > 0 && act !== 1)
            expect(asksAt(listing.listed, level)).toEqual(kept)
        }
      }
    }
  })
})

describe("isNear", () => {
  it("is today, tomorrow and what went by, not the day after", () => {
    const near = (day: string): boolean =>
      isNear({ is: "set", day, minutes: null }, TODAY)
    expect(["2026-12-20", TODAY, "2026-12-30", "2026-12-31"].map(near)).toEqual(
      [true, true, true, false]
    )
  })
})
