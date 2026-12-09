import type { JobBrief } from "@some-ui/job-desk"
import { sampleBrief, samplePrep } from "@some-ui/job-desk/sample"
import { describe, expect, it } from "vitest"

import { briefLinks, briefView, goingOn } from "@/lib/jobs/briefs"
import type { JobEvent, JobsState } from "@/lib/jobs/model"
import { EMPTY } from "@/lib/jobs/model"

const FP = "acme|data analyst|remote"
const AT = "2026-12-09T10:00:00.000Z"

const outcome = (id: string, event: "screen" | "interview"): JobEvent => ({
  id,
  at: AT,
  type: "outcome",
  fingerprint: FP,
  event,
  on: "2026-12-09",
  note: "",
})

const held = (name: string, file: JobBrief): JobsState["briefs"][number] => ({
  name,
  file,
})

describe("a job's brief and plan", () => {
  const brief = { ...sampleBrief(), outcomeId: "s1", fingerprint: FP }
  const state: JobsState = {
    ...EMPTY,
    log: [outcome("s1", "screen"), outcome("i1", "interview")],
    briefs: [
      held("job-brief-s1-r2.json", { ...brief, company: "Acme Health" }),
      held("job-brief-s1.json", brief),
    ],
  }

  it("finds the application's brief for any of its outcomes, the highest revision", () => {
    expect(briefView(state, "s1").brief?.company).toBe("Acme Health")
    expect(briefView(state, "i1").brief?.company).toBe("Acme Health")
    expect(briefView(state, "other").brief).toBeNull()
  })

  it("leads to the brief while one waits, and to the plan once I said go", () => {
    expect(briefLinks(state, ["s1", "i1"], "i1")).toEqual({
      brief: "i1",
      plan: null,
      planned: false,
    })
    const went: JobsState = {
      ...state,
      log: [
        ...state.log,
        {
          id: "a1",
          at: AT,
          type: "answered",
          outcomeId: "i1",
          answer: "go",
          readiness: "ready",
        },
      ],
      briefs: [
        ...state.briefs,
        held("job-prep-i1.json", { ...samplePrep(), outcomeId: "i1" }),
      ],
    }
    expect(briefLinks(went, ["s1", "i1"], null)).toEqual({
      brief: null,
      plan: "i1",
      planned: true,
    })
    expect(briefView(went, "i1").prep?.outcomeId).toBe("i1")
    expect(briefView(went, "i1").answer?.answer).toBe("go")
  })
})

describe("which brief an outcome shows", () => {
  it("is the outcome's own before its application's", () => {
    const brief = { ...sampleBrief(), fingerprint: FP }
    const state: JobsState = {
      ...EMPTY,
      log: [outcome("s1", "screen"), outcome("i1", "interview")],
      briefs: [
        held("job-brief-s1.json", {
          ...brief,
          outcomeId: "s1",
          company: "Early",
        }),
        held("job-brief-i1.json", {
          ...brief,
          outcomeId: "i1",
          company: "Own",
        }),
      ],
    }
    expect(briefView(state, "i1").brief?.company).toBe("Own")
  })
})

describe("getting ready", () => {
  const brief = { ...sampleBrief(), outcomeId: "s1", fingerprint: FP }
  const go: JobEvent = {
    id: "a1",
    at: "2026-12-09T11:00:00.000Z",
    type: "answered",
    outcomeId: "s1",
    answer: "go",
  }
  const base: JobsState = {
    ...EMPTY,
    log: [outcome("s1", "screen"), go],
    briefs: [held("job-brief-s1.json", brief)],
  }

  it("lists a job I said go to, its plan to come or come", () => {
    expect(goingOn(base)).toEqual([
      {
        outcomeId: "s1",
        company: "Acme",
        role: "Data Analyst",
        planned: false,
      },
    ])
    const planned: JobsState = {
      ...base,
      briefs: [
        ...base.briefs,
        held("job-prep-s1.json", { ...samplePrep(), outcomeId: "s1" }),
      ],
    }
    expect(goingOn(planned)[0]?.planned).toBe(true)
  })

  it("lets it go once something of the application reaches the record since, whatever its date", () => {
    // Read from mail after I answered, though sent before.
    const later: JobEvent = {
      ...outcome("i1", "interview"),
      at: "2026-12-09T09:00:00.000Z",
    }
    const moved = { ...base, log: [...base.log, later] }
    expect(goingOn(moved)).toEqual([])
    // Held while the list is on screen.
    expect(goingOn(moved, new Set(["s1"]))).toHaveLength(1)
    // Taken back, it never happened.
    const back: JobEvent = {
      id: "w1",
      at: "2026-12-10T09:00:00.000Z",
      type: "outcome-withdrawn",
      outcomeId: "i1",
    }
    expect(goingOn({ ...moved, log: [...moved.log, back] })).toHaveLength(1)
  })

  it("lets it go once I say I'm done", () => {
    const done: JobEvent = { ...go, id: "a2", answer: "done" }
    expect(goingOn({ ...base, log: [...base.log, done] })).toEqual([])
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
    const { openStored, STORAGE_KEY, writeStored } = await import(
      "@/lib/jobs/stored"
    )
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
