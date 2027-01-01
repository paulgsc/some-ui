import type { JobBrief, When } from "@some-ui/job-desk"
import { sampleBrief, sampleRequests } from "@some-ui/job-desk/sample"
import { describe, expect, it } from "vitest"

import { BRIEF_WORDS } from "@/lib/jobs/brief-words"
import type { EarlierAsk, Booked } from "@/lib/jobs/briefs"
import {
  earlierAsks,
  booked,
  briefView,
  goingBriefs,
  isMeeting,
  stepKindOf,
} from "@/lib/jobs/briefs"
import { waitingAsks } from "@/lib/jobs/course"
import type { Answer, JobEvent, JobsState } from "@/lib/jobs/model"
import { EMPTY } from "@/lib/jobs/model"
import { EventSchema } from "@/lib/jobs/stored"

import { digest } from "./fixture"

const FP = "acme|data analyst|remote"
const AT = "2026-12-09T10:00:00.000Z"
const TODAY = "2026-12-09"

const outcome = (
  id: string,
  event: "screen" | "interview" | "rejected" | "viewed",
  fingerprint = FP
): JobEvent => ({
  id,
  at: AT,
  type: "outcome",
  fingerprint,
  event,
  on: "2026-12-09",
  note: "",
})

const held = (name: string, file: JobBrief): JobsState["briefs"][number] => ({
  name,
  file,
})

const answered = (
  id: string,
  outcomeId: string,
  answer:
    | { answer: "scheduled"; on?: string }
    | { answer: "go" }
    | { answer: "done" },
  at = "2026-12-09T11:00:00.000Z"
): JobEvent => ({ id, at, type: "answered", outcomeId, ...answer })

describe("a reply's deck", () => {
  const brief = { ...sampleBrief(), outcomeId: "s1", fingerprint: FP }
  const state: JobsState = {
    ...EMPTY,
    log: [outcome("s1", "screen"), outcome("i1", "interview")],
    briefs: [
      held("job-brief-s1-r2.json", { ...brief, company: "Acme Health" }),
      held("job-brief-s1.json", brief),
    ],
  }

  it("is the reply's own, the highest revision, never another reply's", () => {
    expect(briefView(state, "s1", TODAY).brief?.company).toBe("Acme Health")
    expect(briefView(state, "i1", TODAY).brief).toBeNull()
    expect(briefView(state, "other", TODAY).brief).toBeNull()
  })

  it("is among those I'm going through with until it's done", () => {
    expect(goingBriefs(state, ["s1", "i1"], TODAY)).toEqual([])
    const scheduled: JobsState = {
      ...state,
      log: [
        ...state.log,
        answered("a1", "s1", { answer: "scheduled", on: "2026-12-12" }),
      ],
    }
    expect(goingBriefs(scheduled, ["s1", "i1"], TODAY)).toEqual(["s1"])
    // A second one I scheduled since comes first, and hides neither.
    const two: JobsState = {
      ...scheduled,
      log: [
        ...scheduled.log,
        answered(
          "a3",
          "i1",
          { answer: "scheduled" },
          "2026-12-10T09:00:00.000Z"
        ),
      ],
      briefs: [
        ...scheduled.briefs,
        held("job-brief-i1.json", { ...brief, outcomeId: "i1" }),
      ],
    }
    expect(goingBriefs(two, ["s1", "i1"], TODAY)).toEqual(["i1", "s1"])
    expect(briefView(scheduled, "s1", TODAY).answer?.answer).toBe("scheduled")
    const done: JobsState = {
      ...scheduled,
      log: [
        ...scheduled.log,
        answered("a2", "s1", { answer: "done" }, "2026-12-13T09:00:00.000Z"),
      ],
    }
    expect(goingBriefs(done, ["s1", "i1"], TODAY)).toEqual([])
  })
})

describe("an ask, where I answer it with no deck", () => {
  const asks = (id: string, ...log: ReadonlyArray<JobEvent>): unknown =>
    briefView({ ...EMPTY, log: [...log] }, id, TODAY).ask

  it("is what it asks while it's open, and nothing once taken back or its job ended", () => {
    const ask = outcome("i1", "interview")
    const said = { event: "interview", on: "2026-12-09" }
    expect(asks("i1", ask)).toEqual(said)
    const at = "2026-12-10T09:00:00.000Z"
    expect(asks("i1", ask, { ...outcome("r1", "rejected"), at })).toBeNull()
    expect(
      asks("i1", ask, {
        id: "w1",
        at,
        type: "outcome-withdrawn",
        outcomeId: "i1",
      })
    ).toBeNull()
    expect(asks("v1", outcome("v1", "viewed"))).toBeNull()
    expect(
      asks("mail-w1", {
        id: "mail-w1",
        at,
        type: "mail-waiting",
        company: "Globex",
        event: "interview",
        on: "2026-12-09",
        note: "",
        source: "mail",
      })
    ).toEqual(said)
  })
})

it("knows the day they wrote only of what was read from my mail, by Los Angeles (C3114)", () => {
  // Sent in the evening here, the next day in UTC.
  const at = "2026-12-10T04:00:00Z"
  const log: ReadonlyArray<JobEvent> = [
    {
      id: "mail-1",
      at,
      type: "outcome",
      fingerprint: FP,
      event: "screen",
      on: "2026-12-09",
      note: "",
      source: "mail",
    },
    {
      id: "mail-2",
      at,
      type: "mail-waiting",
      company: "Acme",
      event: "reply",
      on: "2026-12-09",
      note: "",
      source: "mail",
    },
    { ...outcome("by-hand", "screen"), at },
  ]
  const wrote = (id: string): string | null =>
    briefView({ ...EMPTY, log: [...log] }, id, TODAY).wrote
  expect(["mail-1", "mail-2", "by-hand", "other"].map(wrote)).toEqual([
    "2026-12-09",
    "2026-12-09",
    null,
    null,
  ])
})

describe("coming up", () => {
  const brief = { ...sampleBrief(), outcomeId: "s1", fingerprint: FP }
  const set = answered("a1", "s1", { answer: "scheduled", on: "2026-12-12" })
  const base: JobsState = {
    ...EMPTY,
    log: [outcome("s1", "screen"), set],
    briefs: [held("job-brief-s1.json", brief)],
  }

  it("lists a step I scheduled, with its kind and day from the deck", () => {
    expect(booked(base, TODAY)).toEqual([
      {
        outcomeId: "s1",
        company: "Acme",
        role: "Data Analyst",
        kind: "assessment",
        on: "2026-12-12",
        // A test on a day of my own can be done sooner.
        isTooSoon: false,
        newer: null,
        standing: "ahead",
        appointment: null,
        beside: null,
      },
    ])
  })

  it("never waits on an old request put after what ended it, wherever the check stopped (C3220)", () => {
    const ended: JobEvent = {
      id: "step-s1",
      at: "2026-12-13T10:00:00.000Z",
      type: "step-settled",
      outcomeId: "s1",
      due: "2026-12-12",
      settled: "lapsed",
      source: "mail",
    }
    const ask = outcome("s1", "screen")
    const waits = (...log: ReadonlyArray<JobEvent>): number =>
      waitingAsks({ ...EMPTY, log: [...log] }).length
    // The first file alone, then both, as home may send them.
    expect([waits(ended), waits(ended, ask), waits(ask, ended)]).toEqual([
      0, 0, 0,
    ])
    const done: JobEvent = {
      ...ended,
      settled: "done",
      evidence: "completed",
    }
    for (const over of [ended, done])
      for (const log of [[over], [over, ask]]) {
        expect(waits(...log)).toBe(0)
        // Nor is it listed by its day, as a booking gone by is.
        expect(booked({ ...EMPTY, log }, TODAY)).toEqual([])
      }
    // The request alone, which is what an uncertain one is.
    expect(waits(ask)).toBe(1)
  })

  it("lists a step my mail showed booked while I said nothing, and mine over it (JOBMAIL-ACT)", () => {
    const byMail: JobEvent = {
      id: "step-s1",
      at: "2026-12-13T10:00:00.000Z",
      type: "step-settled",
      outcomeId: "s1",
      due: "2026-12-12",
      settled: "scheduled",
      on: "2026-12-15",
      evidence: "invite",
      source: "mail",
    }
    const quiet: JobsState = { ...base, log: [outcome("s1", "screen"), byMail] }
    // Its deck stays a tap away from the application, as one I scheduled does.
    expect(goingBriefs(quiet, ["s1"], TODAY)).toEqual(["s1"])
    // Not once it lapsed or was done by mail, nor when I answered no over it.
    for (const settled of [
      {
        ...byMail,
        settled: "lapsed" as const,
        on: undefined,
        evidence: undefined,
      },
      {
        ...byMail,
        settled: "done" as const,
        on: undefined,
        evidence: "completed" as const,
      },
    ]) {
      const s: JobsState = { ...base, log: [outcome("s1", "screen"), settled] }
      expect(goingBriefs(s, ["s1"], TODAY)).toEqual([])
    }
    const doneOver: JobsState = {
      ...base,
      log: [
        outcome("s1", "screen"),
        byMail,
        answered("a2", "s1", { answer: "done" }),
      ],
    }
    // Set by them for a day to come, it waits for that day (JT9).
    expect(goingBriefs(doneOver, ["s1"], "2026-12-15")).toEqual(["s1"])
    expect(goingBriefs(doneOver, ["s1"], "2026-12-16")).toEqual([])
    expect(booked(quiet, TODAY).map((b) => [b.outcomeId, b.on])).toEqual([
      ["s1", "2026-12-15"],
    ])
    expect(briefView(quiet, "s1", TODAY).step).toEqual({
      state: "scheduled",
      on: "2026-12-15",
      by: "signal",
    })
    // What I said stands over what mail showed.
    const mine: JobsState = { ...base, log: [...base.log, byMail] }
    expect(booked(mine, TODAY).map((b) => b.on)).toEqual(["2026-12-12"])
  })

  it("comes up on the day the newest message sets, and with none once they call it off (#4550)", () => {
    const booking = (id: string, at: string, day: string | null): JobEvent =>
      EventSchema.parse({
        id: `booking-s1-${id}`,
        at,
        type: "step-booking",
        outcomeId: "s1",
        source: "mail",
        ...(day === null
          ? { says: "cancelled" }
          : {
              says: "booked",
              appointment: {
                at: {
                  day,
                  time: "14:00",
                  until: null,
                  zone: "America/Los_Angeles",
                  said: "a key a newer home adds",
                },
                mode: "video",
                join: "https://meet.acme.example/intro",
                place: null,
                parking: "a key a newer home adds",
              },
            }),
      })
    const first = booking("b1", "2026-12-10T10:00:00Z", "2026-12-15")
    const moved = booking("b2", "2026-12-11T10:00:00Z", "2026-12-16")
    const off = booking("b3", "2026-12-12T10:00:00Z", null)
    const days = (...log: ReadonlyArray<JobEvent>): unknown => {
      const state = { ...base, log: [outcome("s1", "screen"), ...log] }
      return [
        booked(state, TODAY).map((b) => b.on),
        goingBriefs(state, ["s1"], TODAY),
        briefView(state, "s1", TODAY).step.state,
      ]
    }
    expect(first).toMatchObject({ appointment: { mode: "video" } })
    expect(days(first)).toEqual([["2026-12-15"], ["s1"], "scheduled"])
    expect(days(moved, first)).toEqual([["2026-12-16"], ["s1"], "scheduled"])
    // One with a value this build can't read is passed over whole, so a
    // build that reads it takes it in later: never kept half read.
    if (moved.type !== "step-booking" || moved.says !== "booked") {
      throw new Error("a booking")
    }
    const { appointment } = moved
    for (const odd of [
      { mode: "hologram" },
      { join: "tel:1" },
      { place: 1 },
      { at: { ...appointment.at, time: "noon" } },
    ]) {
      expect(
        EventSchema.safeParse({
          ...moved,
          appointment: { ...appointment, ...odd },
        }).success
      ).toBe(false)
    }
    expect(days(first, moved, off)).toEqual([[null], [], "cancelled"])
  })

  it("reads a retired go as going through with no day, after the days set", () => {
    const state: JobsState = {
      ...base,
      log: [
        outcome("s0", "screen", "globex|analyst|remote"),
        answered("a0", "s0", { answer: "go" }),
        ...base.log,
      ],
      briefs: [
        ...base.briefs,
        held("job-brief-s0.json", { ...brief, outcomeId: "s0" }),
      ],
    }
    expect(booked(state, TODAY).map((b) => [b.outcomeId, b.on])).toEqual([
      ["s1", "2026-12-12"],
      ["s0", null],
    ])
  })

  it("keeps it when the application asks something else, and names that ask (C3078)", () => {
    const later = "2026-12-10T09:00:00.000Z"
    const newer = (...since: ReadonlyArray<JobEvent>): unknown =>
      booked({ ...base, log: [...base.log, ...since] }, TODAY).map((b) => [
        b.outcomeId,
        b.newer,
      ])
    const interview = { ...outcome("i1", "interview"), at: later }
    const second = { ...outcome("i2", "interview"), at: later }
    expect(newer(interview)).toEqual([["s1", "i1"]])
    expect(newer(interview, second)).toEqual([["s1", "i2"]])
    // The last sent, whichever this phone heard of last.
    const early = { ...interview, id: "i0", at: "2026-12-09T12:00:00.000Z" }
    expect(newer(interview, early)).toEqual([["s1", "i1"]])
    // Not one taken back, another job's, or one sent before the step's own ask.
    const back: JobEvent = {
      id: "w1",
      at: later,
      type: "outcome-withdrawn",
      outcomeId: "i1",
    }
    expect(newer(interview, back)).toEqual([["s1", null]])
    const other = outcome("i3", "interview", "globex|analyst|remote")
    expect(newer({ ...other, at: later })).toEqual([["s1", null]])
    expect(newer({ ...interview, at: "2026-12-08T09:00:00.000Z" })).toEqual([
      ["s1", null],
    ])
    // One sent since, in whatever order home gave them; and one I had seen
    // when I booked it is no news.
    const [asked, mine] = base.log
    const seen = { ...interview, at: "2026-12-09T10:30:00.000Z" }
    for (const [event, says] of [
      [interview, "i1"],
      [seen, null],
    ] as const) {
      const log = [asked, event, mine]
      expect(booked({ ...base, log }, TODAY).map((x) => x.newer)).toEqual([
        says,
      ])
    }
  })

  it("names a newer ask on a step my mail showed booked too", () => {
    const byMail: JobEvent = {
      id: "step-s1",
      at: "2026-12-10T10:00:00.000Z",
      type: "step-settled",
      outcomeId: "s1",
      due: "2026-12-12",
      settled: "scheduled",
      evidence: "invite",
      source: "mail",
    }
    const at = "2026-12-10T11:00:00.000Z"
    const log = [
      outcome("s1", "screen"),
      byMail,
      { ...outcome("i1", "interview"), at },
    ]
    expect(booked({ ...base, log }, TODAY).map((b) => b.newer)).toEqual(["i1"])
  })

  it("lets it go once the application ended since the reply, whatever ended before", () => {
    // Read from mail after I scheduled it, though sent before I did.
    const at = "2026-12-09T10:30:00.000Z"
    const ended = {
      ...base,
      log: [...base.log, { ...outcome("r1", "rejected"), at }],
    }
    expect(booked(ended, TODAY)).toEqual([])
    // Taken back, it never happened.
    const back: JobEvent = {
      id: "w1",
      at: "2026-12-10T09:00:00.000Z",
      type: "outcome-withdrawn",
      outcomeId: "r1",
    }
    expect(booked({ ...ended, log: [...ended.log, back] }, TODAY)).toHaveLength(
      1
    )
    // An end from before the reply, heard late, or another job's, isn't its.
    const before = "2026-12-09T09:00:00.000Z"
    for (const other of [
      { ...outcome("r2", "rejected"), at: before },
      { ...outcome("r3", "rejected", "globex|analyst|remote"), at },
    ]) {
      expect(
        booked({ ...base, log: [...base.log, other] }, TODAY)
      ).toHaveLength(1)
    }
  })

  it("lists a reply no application was matched to, by its company, until I say it's done", () => {
    const reply: JobEvent = {
      id: "mail-w1",
      at: AT,
      type: "mail-waiting",
      company: "Globex",
      event: "interview",
      on: "2026-12-09",
      note: "",
      source: "mail",
    }
    const state: JobsState = {
      ...EMPTY,
      log: [
        reply,
        answered("a1", "mail-w1", { answer: "scheduled" }),
        outcome("i9", "interview"),
      ],
    }
    expect(booked(state, TODAY)).toEqual([
      {
        outcomeId: "mail-w1",
        company: "Globex",
        role: null,
        kind: null,
        on: null,
        isTooSoon: false,
        newer: null,
        standing: "ahead",
        appointment: null,
        beside: null,
      },
    ])
    const done = answered(
      "a2",
      "mail-w1",
      { answer: "done" },
      "2026-12-12T18:00:00.000Z"
    )
    expect(booked({ ...state, log: [...state.log, done] }, TODAY)).toEqual([])
  })

  it("lets it go once I say it's done", () => {
    const done = answered(
      "a2",
      "s1",
      { answer: "done" },
      "2026-12-12T18:00:00.000Z"
    )
    expect(booked({ ...base, log: [...base.log, done] }, TODAY)).toEqual([])
  })
})

describe("briefs kept on the phone", () => {
  it("reads them all from home again when one kept can't be read", async () => {
    const { inMemoryStorage } = await import("@some-ui/core-utils")
    const { openStored, STORAGE_KEY } = await import("@/lib/jobs/stored")
    const storage = inMemoryStorage()
    const brief = { ...sampleBrief(), outcomeId: "s1", fingerprint: FP }
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        v: 1,
        ...EMPTY,
        briefs: [
          { name: "job-brief-s1.json", file: brief },
          {
            name: "job-brief-s2.json",
            file: { schema: "some-ui.job-brief/9" },
          },
        ],
        home: { ...EMPTY.home, briefsAfter: "job-brief-s2.json" },
      })
    )
    const opened = openStored(storage)
    expect(opened.kind).toBe("kept")
    if (opened.kind !== "kept") return
    expect(opened.state.briefs.map((b) => b.name)).toEqual([
      "job-brief-s1.json",
    ])
    expect(opened.state.home.briefsAfter).toBeNull()
  })
})

describe("briefs a build couldn't read", () => {
  it("sends the phone back to read every brief from the first when it opens", async () => {
    const { inMemoryStorage } = await import("@some-ui/core-utils")
    const { openStored, STORAGE_KEY, writeStored } =
      await import("@/lib/jobs/stored")
    const storage = inMemoryStorage()
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        v: 1,
        ...EMPTY,
        home: {
          ...EMPTY.home,
          briefsAfter: "job-brief-s9.json",
          briefsUnread: ["job-brief-s2.json"],
          briefsUnreadBy: "b1",
        },
      })
    )
    const by = (build: string): string | null => {
      const opened = openStored(storage, build)
      return opened.kind === "kept" ? opened.state.home.briefsAfter : "none"
    }
    // A new build reads them all again; the build that couldn't doesn't.
    expect(by("b1")).toBe("job-brief-s9.json")
    expect(by("b2")).toBeNull()
    // Once: the read is the new build's, so it carries on from where it got.
    const opened = openStored(storage, "b2")
    if (opened.kind !== "kept") throw new Error("not kept")
    expect(opened.state.home.briefsUnreadBy).toBe("b2")
    writeStored(storage, {
      ...opened.state,
      home: { ...opened.state.home, briefsAfter: "job-brief-s4.json" },
    })
    expect(by("b2")).toBe("job-brief-s4.json")
  })
})

describe("one kind of step", () => {
  it("names a reply's kind from its deck alone, and none before one came", () => {
    const state: JobsState = {
      ...EMPTY,
      log: [outcome("s1", "screen")],
      briefs: [
        held("job-brief-s1.json", {
          ...sampleBrief(),
          outcomeId: "s1",
          fingerprint: FP,
        }),
      ],
    }
    expect(stepKindOf(state, "s1")).toBe("assessment")
    expect(stepKindOf(state, "s2")).toBeNull()
  })
})

describe("JT6: the way back to a request I answered (#4642)", () => {
  const no = (id: string, of: string, at: string): JobEvent => ({
    id,
    at,
    type: "answered",
    outcomeId: of,
    answer: "no-go",
    reason: "timing",
  })
  const all = (...log: ReadonlyArray<JobEvent>): ReadonlyArray<EarlierAsk> =>
    earlierAsks(
      { ...EMPTY, log: [outcome("s1", "interview"), ...log] },
      FIRST,
      Infinity
    ).asks
  const [T1, T2] = ["2026-12-10T10:00:00Z", "2026-12-11T10:00:00Z"]
  const FIRST = "2026-12-10"
  const later: JobEvent = {
    id: "l1",
    at: T2,
    type: "answered",
    outcomeId: "s1",
    answer: "later",
  }

  it.each<
    readonly [
      string,
      ReadonlyArray<JobEvent>,
      ReadonlyArray<readonly [string, string]>,
    ]
  >([
    ["I said nothing", [], []],
    ["I put it aside", [later], []],
    [
      "I scheduled it",
      [answered("a1", "s1", { answer: "scheduled" }, T1)],
      [["s1", "scheduled"]],
    ],
    [
      "I said I'd go through, before that was retired",
      [answered("a1", "s1", { answer: "go" }, T1)],
      [["s1", "go"]],
    ],
    [
      "it asks nothing of me",
      [outcome("v1", "viewed"), no("a1", "v1", T1)],
      [],
    ],
    [
      "I did it",
      [answered("a1", "s1", { answer: "done" }, T1)],
      [["s1", "done"]],
    ],
    ["I let it go", [no("a1", "s1", T1)], [["s1", "no-go"]]],
    [
      "I let it go, then scheduled it",
      [no("a1", "s1", T1), answered("a2", "s1", { answer: "scheduled" }, T2)],
      [["s1", "scheduled"]],
    ],
    [
      "I scheduled it, then let it go",
      [answered("a1", "s1", { answer: "scheduled" }, T1), no("a2", "s1", T2)],
      [["s1", "no-go"]],
    ],
    [
      "I took it back",
      [
        no("a1", "s1", T1),
        { id: "w1", at: T2, type: "outcome-withdrawn", outcomeId: "s1" },
      ],
      [],
    ],
    // What ended its job says nothing here, neither way.
    [
      "a rejection came after",
      [no("a1", "s1", T1), outcome("r1", "rejected")],
      [["s1", "no-go"]],
    ],
    ["a rejection came, and I said nothing", [outcome("r1", "rejected")], []],
    [
      "I let two go, the last first",
      [outcome("s2", "screen"), no("a1", "s1", T1), no("a2", "s2", T2)],
      [
        ["s2", "no-go"],
        ["s1", "no-go"],
      ],
    ],
  ])("is there or not when %s", (_, log, says) => {
    expect(all(...log).map((a) => [a.outcomeId, a.answer?.answer])).toEqual(
      says
    )
  })

  it("says whose it is and what it asked by its deck, and lists the newest first, as many as asked", () => {
    const [one] = earlierAsks(
      {
        ...EMPTY,
        log: [outcome("s1", "screen"), no("a1", "s1", T1)],
        briefs: [
          held("job-brief-s1.json", {
            ...sampleBrief(),
            outcomeId: "s1",
            fingerprint: FP,
          }),
        ],
      },
      FIRST,
      1
    ).asks
    expect(one).toMatchObject({
      company: "Acme",
      role: "Data Analyst",
      kind: "assessment",
    })
    const log = [
      outcome("s1", "interview"),
      outcome("s2", "interview"),
      no("a1", "s1", T1),
      no("a2", "s2", T2),
    ]
    const some = (most: number): unknown => {
      const { asks, hasMore } = earlierAsks({ ...EMPTY, log }, FIRST, most)
      return [asks.map((a) => a.outcomeId), hasMore]
    }
    expect(some(1)).toEqual([["s2"], true])
    expect(some(2)).toEqual([["s2", "s1"], false])
  })

  it("goes by when I answered, not by the order the phone heard it", () => {
    const ids = all(
      outcome("s2", "interview"),
      no("a2", "s2", T2),
      no("a1", "s1", T1)
    ).map((r) => r.outcomeId)
    expect(ids).toEqual(["s2", "s1"])
  })

  it("says each answer as I gave it, and a screen no deck told apart as either", () => {
    const says = (event: "screen" | "interview", a: Answer): string => {
      const [row] = earlierAsks(
        {
          ...EMPTY,
          log: [
            outcome("s1", event),
            { id: "a1", at: T1, type: "answered", outcomeId: "s1", ...a },
          ],
        },
        FIRST,
        1
      ).asks
      return BRIEF_WORDS.earlierSays(row)
    }
    expect(says("screen", { answer: "scheduled", on: "2026-12-20" })).toBe(
      "A screen or a test, asked Dec 9. You scheduled it for Dec 20."
    )
    expect(says("interview", { answer: "scheduled" })).toBe(
      "An interview, asked Dec 9. You scheduled it."
    )
    expect(says("interview", { answer: "go" })).toBe(
      "An interview, asked Dec 9. You said you’d go through."
    )
  })

  it("holds one that matched no job, by its company", () => {
    const [one] = all(
      {
        id: "m1",
        at: AT,
        type: "mail-waiting",
        company: "Stonebridge Services",
        event: "reply",
        on: "2026-12-09",
        note: "",
        source: "mail",
      },
      no("a1", "m1", T1)
    )
    expect(one).toMatchObject({
      outcomeId: "m1",
      company: "Stonebridge Services",
    })
  })
})

describe("what my mail says of a booked step (#4555, gates 7 and 8)", () => {
  const at = { day: "2026-12-16", time: null, until: null, zone: null }
  const booking = (id: string, sent: string, day: string | null): JobEvent =>
    EventSchema.parse({
      id: `booking-s1-${id}`,
      at: sent,
      type: "step-booking",
      outcomeId: "s1",
      source: "mail",
      ...(day === null
        ? { says: "cancelled" }
        : {
            says: "booked",
            appointment: {
              at: { ...at, day },
              mode: "video",
              join: null,
              place: null,
            },
          }),
    })
  const [EARLY, LATE] = ["2026-12-09T12:00:00Z", "2026-12-09T13:00:00Z"]
  const rowOf = (
    today: string,
    ...log: ReadonlyArray<JobEvent>
  ): Booked | undefined =>
    booked({ ...EMPTY, log: [outcome("s1", "interview"), ...log] }, today).find(
      (b) => b.outcomeId === "s1"
    )
  const mine = (on?: string): JobEvent =>
    answered("a1", "s1", {
      answer: "scheduled",
      ...(on === undefined ? {} : { on }),
    })

  it("JT9: keeps a call I said is done before its day, over every order of its booking, its move and my done", () => {
    const [first, second] = ["2026-12-16", "2026-12-20"]
    const done = (at: string): JobEvent =>
      answered("a9", "s1", { answer: "done" }, at)
    const books = (at: string): JobEvent => booking("b1", at, first)
    const moves = (at: string): JobEvent => booking("b2", at, second)
    const off = (at: string): JobEvent => booking("b3", at, null)
    const days = ["2026-12-10", "2026-12-11", "2026-12-12"].map(
      (day) => `${day}T18:00:00Z`
    )
    const [one = "", two = "", three = ""] = days
    const cases: ReadonlyArray<
      readonly [string, ReadonlyArray<JobEvent>, string | null]
    > = [
      ["booked, done", [books(one), done(two)], first],
      ["done, booked", [done(one), books(two)], first],
      ["booked, moved, done", [books(one), moves(two), done(three)], second],
      ["booked, done, moved", [books(one), done(two), moves(three)], second],
      ["done, booked, moved", [done(one), books(two), moves(three)], second],
      ["booked, called off, done", [books(one), off(two), done(three)], null],
      ["done, never booked", [done(one)], null],
      ["done on its day", [books(one), done(`${first}T18:00:00Z`)], null],
    ]
    for (const [name, log, until] of cases) {
      const state = { ...EMPTY, log: [outcome("s1", "interview"), ...log] }
      const said = (today: string): unknown => ({
        rows: booked(state, today).map((b) => [b.on, b.standing, b.isTooSoon]),
        step: briefView(state, "s1", today).step,
        // The record keeps what I said, whatever it reads as.
        answer: briefView(state, "s1", today).answer?.answer,
      })
      for (const today of [
        "2026-12-13",
        first,
        "2026-12-17",
        second,
        "2026-12-21",
      ])
        expect([name, today, said(today)]).toEqual([
          name,
          today,
          until === null || today > until
            ? { rows: [], step: { state: "done", by: "owner" }, answer: "done" }
            : {
                rows: [[until, "ahead", today < until]],
                step: { state: "scheduled", on: until, by: "owner" },
                answer: "done",
              },
        ])
    }
  })

  it("JT9: says for a week that a call I said is done was called off since", () => {
    const at = (day: string): string => `${day}T18:00:00Z`
    const state = {
      ...EMPTY,
      log: [
        outcome("s1", "interview"),
        booking("b1", at("2026-12-10"), "2026-12-20"),
        answered("a1", "s1", { answer: "done" }, at("2026-12-11")),
        booking("b2", at("2026-12-12"), null),
      ],
    }
    expect(booked(state, "2026-12-13")).toMatchObject([
      { outcomeId: "s1", standing: "called-off", isTooSoon: false },
    ])
    expect(briefView(state, "s1", "2026-12-13")).toMatchObject({
      step: { state: "cancelled" },
      aheadOn: null,
    })
    expect(booked(state, "2026-12-20")).toEqual([])
    // Said twice, by an email and a calendar, it is said the same.
    const twice = {
      ...state,
      log: [...state.log, booking("b3", at("2026-12-13"), null)],
    }
    expect(booked(twice, "2026-12-14")).toMatchObject([
      { outcomeId: "s1", standing: "called-off" },
    ])
    // It goes sooner once the day it was for has gone (#4769).
    const near = {
      ...EMPTY,
      log: [
        outcome("s1", "interview"),
        booking("b1", at("2026-12-10"), "2026-12-14"),
        answered("a1", "s1", { answer: "done" }, at("2026-12-11")),
        booking("b2", at("2026-12-13"), null),
      ],
    }
    expect(booked(near, "2026-12-14")).toMatchObject([
      { outcomeId: "s1", standing: "called-off" },
    ])
    expect(booked(near, "2026-12-15")).toEqual([])
  })

  it("JT9: lets a done stand over a call-off that came once it was really done", () => {
    const at = (day: string): string => `${day}T18:00:00Z`
    const done = (day: string): JobEvent =>
      answered("a1", "s1", { answer: "done" }, at(day))
    const off = booking("b2", at("2026-12-12"), null)
    const books = (day: string): JobEvent =>
      booking("b1", at("2026-12-09"), day)
    for (const log of [
      // Done on its day, or with no day known.
      [books("2026-12-11"), done("2026-12-11"), off],
      [done("2026-12-11"), off],
      // Said early, and its day had gone by when they wrote.
      [books("2026-12-11"), done("2026-12-10"), off],
    ]) {
      const state = { ...EMPTY, log: [outcome("s1", "interview"), ...log] }
      expect(booked(state, "2026-12-13")).toEqual([])
      expect(briefView(state, "s1", "2026-12-13").step).toEqual({
        state: "done",
        by: "owner",
      })
    }
  })

  it("JT9: shows on a call said done early what my mail has of it", () => {
    const state = {
      ...EMPTY,
      log: [
        outcome("s1", "interview"),
        booking("b1", "2026-12-10T18:00:00Z", "2026-12-20"),
        answered("a1", "s1", { answer: "done" }, "2026-12-11T18:00:00Z"),
      ],
    }
    expect(briefView(state, "s1", "2026-12-12").appointment).toMatchObject({
      at: { day: "2026-12-20" },
      mode: "video",
    })
    expect(briefView(state, "s1", "2026-12-21").appointment).toBeNull()
  })

  describe("JT9: what else tells the day, or takes it away", () => {
    const FAR = "2026-12-20"
    const done = answered(
      "a9",
      "s1",
      { answer: "done" },
      "2026-12-10T18:00:00Z"
    )
    const mine = (on: string): JobEvent =>
      answered("a5", "s1", { answer: "scheduled", on }, "2026-12-10T12:00:00Z")
    const exact = (
      id: string,
      kind: "interview" | "assessment",
      day: string,
      replaces: string | null = null
    ): JobsState["briefs"][number] => {
      const base = sampleRequests().find((s) => s.message === "M05")?.brief
      if (base?.schema !== "some-ui.job-brief/4") throw new Error("a /4 deck")
      const [first, ...rest] = base.cards
      const happens = { is: "set", at: { ...at, day } } as const
      const cards: typeof base.cards = [
        { ...first, kind, happens, replyBy: null, replaces },
        ...rest,
      ]
      return held(`job-brief-${id}.json`, { ...base, outcomeId: id, cards })
    }
    const read = (state: JobsState, id = "s1"): unknown => ({
      rows: booked(state, TODAY_9).map((b) => [b.outcomeId, b.on]),
      links: goingBriefs(state, [id], TODAY_9),
      aheadOn: briefView(state, id, TODAY_9).aheadOn,
    })
    const TODAY_9 = "2026-12-12"
    const ahead = { rows: [["s1", FAR]], links: ["s1"], aheadOn: FAR }
    const gone = { rows: [], links: [], aheadOn: null }

    it("an interview's deck from before the exact request", () => {
      const base = sampleBrief()
      if (base.schema !== "some-ui.job-brief/3") throw new Error("a /3 deck")
      const [first, ...rest] = base.cards
      const cards: typeof base.cards = [
        { ...first, kind: "interview", by: FAR },
        ...rest,
      ]
      const file = { ...base, outcomeId: "s1", cards }
      expect(
        read({
          ...EMPTY,
          log: [outcome("s1", "interview"), done],
          briefs: [held("job-brief-s1.json", file)],
        })
      ).toEqual(ahead)
    })

    it("a day of mine: my own for a call, theirs kept when I say it, a plan for a test", () => {
      const on = (kind: "interview" | "assessment", day: string): unknown =>
        read({
          ...EMPTY,
          log: [outcome("s1", "screen"), mine(day), done],
          briefs: [exact("s1", kind, FAR)],
        })
      expect(on("assessment", FAR)).toEqual(ahead)
      expect(on("interview", "2026-12-18")).toEqual({
        rows: [["s1", "2026-12-18"]],
        links: ["s1"],
        aheadOn: "2026-12-18",
      })
      expect(on("assessment", "2026-12-18")).toEqual(gone)
    })

    it("my mail showing it done takes the day away", () => {
      const shown = EventSchema.parse({
        id: "step-s1",
        at: "2026-12-11T18:00:00Z",
        type: "step-settled",
        outcomeId: "s1",
        due: "2026-12-10",
        settled: "done",
        evidence: "completed",
        source: "mail",
      })
      expect(
        read({
          ...EMPTY,
          log: [outcome("s1", "screen"), done, shown],
          briefs: [exact("s1", "assessment", FAR)],
        })
      ).toEqual(gone)
    })

    it("one a later request took the place of is done at once, and never offers the old day", () => {
      const later = {
        ...outcome("s2", "interview"),
        at: "2026-12-11T10:00:00Z",
      }
      const briefs = [
        exact("s1", "interview", FAR),
        exact("s2", "interview", "2026-12-25", "s1"),
      ]
      const log = [outcome("s1", "interview"), later]
      expect(read({ ...EMPTY, log, briefs })).toEqual(gone)
      const said = { ...EMPTY, log: [...log, done], briefs }
      expect(read(said)).toEqual(gone)
      expect(briefView(said, "s1", TODAY_9).step.state).toBe("done")
    })

    it("a reply that matched no job has its own", () => {
      const reply: JobEvent = {
        id: "s1",
        at: AT,
        type: "mail-waiting",
        company: "Globex",
        event: "interview",
        on: "2026-12-09",
        note: "",
        source: "mail",
      }
      expect(
        read({
          ...EMPTY,
          log: [reply, done],
          briefs: [exact("s1", "interview", FAR)],
        })
      ).toEqual(ahead)
    })

    it("on the day itself it may be done", () => {
      const state = {
        ...EMPTY,
        log: [outcome("s1", "interview")],
        briefs: [exact("s1", "interview", TODAY_9)],
      }
      expect(briefView(state, "s1", TODAY_9).aheadOn).toBeNull()
      expect(briefView(state, "s1", "2026-12-11").aheadOn).toBe(TODAY_9)
    })
  })

  it("JT4: lists what is booked by when it is, over two of one day or another, a time or none, and whose day it is", () => {
    /** A call my mail booked, or one I set for `mine` that it moved or confirmed. */
    type Call = { at: When; when: string; mine: string | null }
    const here = "America/Los_Angeles"
    // Each as the email gives it, and when that is for me.
    const whens = [
      [{ time: "09:00", zone: here }, "09:00"],
      [{ time: "14:00", zone: here }, "14:00"],
      [{ time: "14:00", zone: "America/New_York" }, "11:00"],
      [{ time: "09:00", zone: null }, "end"],
      [{ time: null, zone: null }, "end"],
    ] as const
    const calls = ["2026-12-16", "2026-12-17"].flatMap((day) =>
      whens.flatMap(([given, mine]) =>
        [null, day, "2026-12-15"].map((said): Call => ({
          at: { day, until: null, ...given },
          when: `${day} ${mine}`,
          mine: said,
        }))
      )
    )
    const log = (id: string, call: Call): ReadonlyArray<JobEvent> => [
      outcome(id, "interview", `${id}|role|remote`),
      ...(call.mine === null
        ? []
        : [answered(`a-${id}`, id, { answer: "scheduled", on: call.mine })]),
      EventSchema.parse({
        id: `booking-${id}-b`,
        at: LATE,
        type: "step-booking",
        outcomeId: id,
        source: "mail",
        says: "booked",
        appointment: {
          at: call.at,
          mode: "video",
          join: null,
          place: null,
        },
      }),
    ]
    const pairs = calls.flatMap((a) => calls.map((b) => [a, b] as const))
    const wrong = pairs.filter(([a, b]) => {
      const state = { ...EMPTY, log: [...log("s1", a), ...log("s2", b)] }
      const ids = booked(state, TODAY).map((r) => r.outcomeId)
      return ids.join() !== (a.when <= b.when ? "s1,s2" : "s2,s1")
    })
    expect(pairs).toHaveLength(30 ** 2)
    expect(wrong).toEqual([])
  })

  it("leaves my answer standing, and says beside it that they moved it or called it off", () => {
    const moved = rowOf(TODAY, mine("2026-12-15"), booking("b1", LATE, at.day))
    expect(moved).toMatchObject({
      on: "2026-12-15",
      standing: "ahead",
      appointment: { at, mode: "video" },
      beside: { says: "moved", to: at },
    })
    for (const on of ["2026-12-15", undefined]) {
      expect(
        rowOf(
          TODAY,
          mine(on),
          booking("b1", EARLY, at.day),
          booking("b2", LATE, null)
        )
      ).toMatchObject({ standing: "ahead", beside: { says: "called-off" } })
    }
    // The same day, or a day where I gave none, is no other.
    for (const on of [at.day, undefined]) {
      expect(rowOf(TODAY, mine(on), booking("b1", LATE, at.day))).toMatchObject(
        {
          on: at.day,
          beside: null,
          appointment: { mode: "video" },
        }
      )
    }
  })

  it("says one they called off for a week, though I said nothing and its job isn't listed", () => {
    const off = [booking("b1", EARLY, at.day), booking("b2", LATE, null)]
    expect(rowOf(TODAY, ...off)).toMatchObject({
      company: "acme",
      standing: "called-off",
      on: null,
      beside: null,
    })
    expect(rowOf("2026-12-16", ...off)?.standing).toBe("called-off")
    expect(rowOf("2026-12-17", ...off)).toBeUndefined()
    // By the day it was sent in Pacific time, not UTC's.
    const evening = booking("b2", "2026-12-10T02:00:00Z", null)
    expect(rowOf("2026-12-17", evening)).toBeUndefined()
    // Booked only, it shows too, whoever's job it is.
    expect(rowOf(TODAY, booking("b1", EARLY, at.day))).toMatchObject({
      company: "acme",
      standing: "ahead",
      appointment: { at },
    })
  })

  it("leaves one whose day went by out, never as still ahead (#4769)", () => {
    const standing = (today: string): string | undefined =>
      rowOf(today, mine("2026-12-15"))?.standing
    expect([standing("2026-12-15"), standing("2026-12-16")]).toEqual([
      "ahead",
      undefined,
    ])
    expect(rowOf("2027-02-01", mine())?.standing).toBe("ahead")
    // One mail has moved is past only when both days are.
    const moved = (today: string): string | undefined =>
      rowOf(today, mine("2026-12-15"), booking("b1", LATE, "2026-12-18"))
        ?.standing
    expect([moved("2026-12-18"), moved("2026-12-19")]).toEqual([
      "ahead",
      undefined,
    ])
  })

  it("hears a day, or that it's done, from the older kind of settlement too", () => {
    const step = (rest: Readonly<Record<string, string>>): JobEvent =>
      EventSchema.parse({
        id: "step-s1",
        at: LATE,
        type: "step-settled",
        outcomeId: "s1",
        due: "2026-12-15",
        source: "mail",
        ...rest,
      })
    expect(
      rowOf(
        TODAY,
        mine("2026-12-15"),
        step({ settled: "done", evidence: "completed" })
      )?.beside
    ).toEqual({ says: "done" })
    expect(
      rowOf(
        TODAY,
        mine("2026-12-15"),
        step({ settled: "scheduled", evidence: "invite", on: at.day })
      )
    ).toMatchObject({
      beside: { says: "moved", to: at },
      appointment: { at, mode: null },
    })
  })

  it("tells a call or an interview from other work I set a day for", () => {
    const state: JobsState = {
      ...EMPTY,
      log: [
        outcome("s1", "interview"),
        outcome("s2", "screen"),
        answered("a1", "s1", { answer: "scheduled" }),
        answered("a2", "s2", { answer: "scheduled" }),
      ],
      briefs: [
        held("job-brief-s2.json", { ...sampleBrief(), outcomeId: "s2" }),
      ],
    }
    expect(
      booked(state, TODAY).map((b) => [b.outcomeId, isMeeting(state, b)])
    ).toEqual([
      ["s1", true],
      ["s2", false],
    ])
  })

  it("tells one with no deck by how they meet, and an unmatched reply by what it asks", () => {
    const reply: JobEvent = {
      id: "mail-w1",
      at: AT,
      type: "mail-waiting",
      company: "Globex",
      event: "interview",
      on: "2026-12-09",
      note: "",
      source: "mail",
    }
    const state: JobsState = {
      ...EMPTY,
      log: [
        outcome("s1", "screen"),
        booking("b1", LATE, at.day),
        outcome("s2", "screen", "globex|analyst|remote"),
        answered("a2", "s2", { answer: "scheduled" }),
        reply,
        answered("a3", "mail-w1", { answer: "scheduled" }),
      ],
    }
    expect(
      new Map(
        booked(state, TODAY).map((b) => [b.outcomeId, isMeeting(state, b)])
      )
    ).toEqual(
      new Map([
        ["s1", true],
        ["s2", false],
        ["mail-w1", true],
      ])
    )
  })
})

describe("the application an ask answers", () => {
  const D1 = digest("2026-12-02")
  const D2 = digest("2026-12-21")
  const { fingerprint } = D1.picks[0]
  const again = {
    ...D2.picks[0],
    fingerprint,
    wants: "Something else by then",
  }
  const from = (
    day: string,
    pickId: string,
    result: "submitted" | "gave-up" | null
  ): ReadonlyArray<JobEvent> => {
    const ref = { day, pickId, fingerprint, at: `${day}T20:00:00Z` }
    return [
      { ...ref, id: `t-${day}`, type: "taken" },
      ...(result === null
        ? []
        : [
            {
              ...ref,
              id: `d-${day}`,
              type: "debrief" as const,
              minutes: null,
              friction: null,
              chips: [],
              what: "",
              voice: [],
              result,
            },
          ]),
    ]
  }
  const appliedOnce = (...log: ReadonlyArray<JobEvent>): unknown =>
    briefView(
      {
        ...EMPTY,
        digests: [{ ...D2, picks: [again, ...D2.picks.slice(1)] }, D1],
        log: [...log, outcome("s1", "screen", fingerprint)],
      },
      "s1",
      TODAY
    ).applied
  const mailed: JobEvent = {
    id: "mail-a",
    at: "2026-12-03T10:00:00Z",
    type: "applied",
    fingerprint,
    company: "Acme",
    title: "Data Analyst",
    location: "Remote",
    board: "indeed",
    on: "2026-12-03",
    note: "",
    source: "mail",
  }
  const { location, compensation } = D1.picks[0].posting
  const first = { location, pay: compensation, saved: [D1.picks[0].wants] }

  it("is the one sent by the day they asked, not one sent since", () => {
    expect(
      appliedOnce(
        ...from("2026-12-02", D1.picks[0].id, "submitted"),
        ...from("2026-12-21", again.id, "submitted")
      )
    ).toEqual({ ...first, on: "2026-12-02", board: null })
  })

  it("is none for a pick never sent, and takes its day and board from the board's email", () => {
    expect(
      appliedOnce(...from("2026-12-02", D1.picks[0].id, "gave-up"))
    ).toBeNull()
    expect(appliedOnce(...from("2026-12-02", D1.picks[0].id, null))).toBeNull()
    expect(
      appliedOnce(...from("2026-12-02", D1.picks[0].id, null), mailed)
    ).toEqual({ ...first, on: "2026-12-03", board: "indeed" })
    expect(appliedOnce(mailed)).toEqual({
      on: "2026-12-03",
      board: "indeed",
      location: "Remote",
      pay: null,
      saved: [],
    })
  })
})
