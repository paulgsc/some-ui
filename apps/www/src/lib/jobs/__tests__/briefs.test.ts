import type { JobBrief } from "@some-ui/job-desk"
import { sampleBrief, samplePrep } from "@some-ui/job-desk/sample"
import { describe, expect, it } from "vitest"

import { briefLinks, briefView } from "@/lib/jobs/briefs"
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
    })
    expect(briefView(went, "i1").prep?.outcomeId).toBe("i1")
    expect(briefView(went, "i1").answer?.answer).toBe("go")
  })
})
