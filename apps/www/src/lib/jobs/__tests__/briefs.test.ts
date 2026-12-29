import type { JobBrief } from "@some-ui/job-desk"
import { sampleBrief } from "@some-ui/job-desk/sample"
import { describe, expect, it } from "vitest"

import { booked, briefLink, briefView, stepKindOf } from "@/lib/jobs/briefs"
import type { JobEvent, JobsState } from "@/lib/jobs/model"
import { EMPTY } from "@/lib/jobs/model"
import { EventSchema } from "@/lib/jobs/stored"

const FP = "acme|data analyst|remote"
const AT = "2026-12-09T10:00:00.000Z"

const outcome = (
  id: string,
  event: "screen" | "interview",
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
    expect(briefView(state, "s1").brief?.company).toBe("Acme Health")
    expect(briefView(state, "i1").brief).toBeNull()
    expect(briefView(state, "other").brief).toBeNull()
  })

  it("leads to the deck that waits, then to the one I'm going through with, never one done", () => {
    expect(briefLink(state, ["s1", "i1"], "s1")).toBe("s1")
    // The interview waits but has no deck; nothing I'm going through with.
    expect(briefLink(state, ["s1", "i1"], "i1")).toBeNull()
    const scheduled: JobsState = {
      ...state,
      log: [
        ...state.log,
        answered("a1", "s1", { answer: "scheduled", on: "2026-12-12" }),
      ],
    }
    expect(briefLink(scheduled, ["s1", "i1"], null)).toBe("s1")
    expect(briefView(scheduled, "s1").answer?.answer).toBe("scheduled")
    const done: JobsState = {
      ...scheduled,
      log: [
        ...scheduled.log,
        answered("a2", "s1", { answer: "done" }, "2026-12-13T09:00:00.000Z"),
      ],
    }
    expect(briefLink(done, ["s1", "i1"], null)).toBeNull()
  })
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
    expect(booked(base)).toEqual([
      {
        outcomeId: "s1",
        company: "Acme",
        role: "Data Analyst",
        kind: "assessment",
        on: "2026-12-12",
        brief: true,
      },
    ])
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
    expect(briefLink(quiet, ["s1"], null)).toBe("s1")
    // Not once it lapsed or was done by mail, nor when I answered no or done over it.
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
      expect(briefLink(s, ["s1"], null)).toBeNull()
    }
    const doneOver: JobsState = {
      ...base,
      log: [
        outcome("s1", "screen"),
        byMail,
        answered("a2", "s1", { answer: "done" }),
      ],
    }
    expect(briefLink(doneOver, ["s1"], null)).toBeNull()
    expect(booked(quiet).map((b) => [b.outcomeId, b.on])).toEqual([
      ["s1", "2026-12-15"],
    ])
    expect(briefView(quiet, "s1").step).toEqual({
      state: "scheduled",
      on: "2026-12-15",
      by: "signal",
    })
    // What I said stands over what mail showed.
    const mine: JobsState = { ...base, log: [...base.log, byMail] }
    expect(booked(mine).map((b) => b.on)).toEqual(["2026-12-12"])
  })

  it("comes up on the day the newest message sets, and leaves when they call it off (#4550)", () => {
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
        booked(state).map((b) => b.on),
        briefLink(state, ["s1"], null),
        briefView(state, "s1").step.state,
      ]
    }
    expect(first).toMatchObject({ appointment: { mode: "video" } })
    expect(days(first)).toEqual([["2026-12-15"], "s1", "scheduled"])
    expect(days(moved, first)).toEqual([["2026-12-16"], "s1", "scheduled"])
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
    expect(days(first, moved, off)).toEqual([[], null, "cancelled"])
  })

  it("reads a retired go as going through with no day, after the days set", () => {
    const state: JobsState = {
      ...base,
      log: [
        // Another application, so the screen after it doesn't move it on.
        outcome("s0", "screen", "globex|analyst|remote"),
        answered("a0", "s0", { answer: "go" }),
        ...base.log,
      ],
      briefs: [
        ...base.briefs,
        held("job-brief-s0.json", { ...brief, outcomeId: "s0" }),
      ],
    }
    expect(booked(state).map((b) => [b.outcomeId, b.on, b.brief])).toEqual([
      ["s1", "2026-12-12", true],
      ["s0", null, true],
    ])
  })

  it("lets it go once something of the application reaches the record since, whatever its date", () => {
    // Read from mail after I answered, though sent before.
    const later: JobEvent = {
      ...outcome("i1", "interview"),
      at: "2026-12-09T09:00:00.000Z",
    }
    const moved = { ...base, log: [...base.log, later] }
    expect(booked(moved)).toEqual([])
    // Held while the list is on screen.
    expect(booked(moved, new Set(["s1"]))).toHaveLength(1)
    // Taken back, it never happened.
    const back: JobEvent = {
      id: "w1",
      at: "2026-12-10T09:00:00.000Z",
      type: "outcome-withdrawn",
      outcomeId: "i1",
    }
    expect(booked({ ...moved, log: [...moved.log, back] })).toHaveLength(1)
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
    expect(booked(state)).toEqual([
      {
        outcomeId: "mail-w1",
        company: "Globex",
        role: null,
        kind: null,
        on: null,
        brief: false,
      },
    ])
    const done = answered(
      "a2",
      "mail-w1",
      { answer: "done" },
      "2026-12-12T18:00:00.000Z"
    )
    expect(booked({ ...state, log: [...state.log, done] })).toEqual([])
  })

  it("lets it go once I say it's done", () => {
    const done = answered(
      "a2",
      "s1",
      { answer: "done" },
      "2026-12-12T18:00:00.000Z"
    )
    expect(booked({ ...base, log: [...base.log, done] })).toEqual([])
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
    expect(stepKindOf(state, null)).toBeNull()
  })
})
