/**
 * Why I let an ask pass, said aloud (C3095): named by the answer, home's for
 * me alone, and in no file a run reads.
 */
import { describe, expect, it } from "vitest"

import { ASKS_NOW, seedRequests } from "@/test-support/jobs-asks"
import { jobsNotes } from "@/lib/home-link/voice-out"
import { decisionsFile } from "@/lib/jobs/files"
import type { JobEvent, JobsState, VoiceNote } from "@/lib/jobs/model"
import { step } from "@/lib/jobs/model"
import { createJobsRuntime } from "@/lib/jobs/runtime"
import { EventSchema } from "@/lib/jobs/stored"
import {
  askOwner,
  draftVoice,
  formTakes,
  MAX_ANSWER_VOICE,
} from "@/lib/jobs/voice-forms"

import { ports } from "./fixture"

const ASK = "mail-18f0000000000004"
const OTHER = "mail-18f0000000000005"
const AT = "2026-12-29T18:00:00.000Z"

const seeded = (): JobsState => {
  const jobs = createJobsRuntime(
    ports({ now: () => new Date(ASKS_NOW), dayOf: () => "2026-12-29" })
  )
  seedRequests(jobs)
  return jobs.getSnapshot().state
}
const note = (id: string, ask = ASK): VoiceNote => ({
  id,
  mimeType: "audio/webm",
  durationMs: 4_000,
  owner: askOwner(ask),
  at: AT,
})
const said = (
  state: JobsState,
  ...notes: ReadonlyArray<VoiceNote>
): JobsState =>
  notes.reduce((s, each) => step(s, { type: "voice-kept", note: each }), state)
const answered = (
  state: JobsState,
  answer: Record<string, unknown>,
  id = "a1"
): JobsState => {
  const event = EventSchema.parse({
    id,
    at: AT,
    type: "answered",
    outcomeId: ASK,
    ...answer,
  })
  const { id: _id, at: _at, ...draft } = event
  return step(state, { type: "record", event: draft, stamp: { id, at: AT } })
}
const NO = { answer: "no-go", reason: "pay" }
const out = (state: JobsState): ReadonlyArray<unknown> =>
  jobsNotes(state).map(({ id, of, ref }) => [id, of, ref])

describe("a reason said aloud", () => {
  it("goes home as its own kind under the ask, with what was said again or set aside", () => {
    let state = said(seeded(), note("v1"), note("v2"), note("b1", OTHER))
    // Nothing goes before I answer.
    expect(out(state)).toEqual([])
    state = step(state, { type: "voice-set-aside", id: "v1", at: AT })
    expect(draftVoice(state, askOwner(ASK)).map((n) => n.id)).toEqual(["v2"])
    state = answered(state, { ...NO, voice: ["v2"] })
    expect(out(state)).toEqual([
      ["v2", "jobs-answer", ASK],
      ["v1", "jobs-answer", ASK],
    ])
    // Its form starts empty again; the other ask's keeps its own.
    expect(formTakes(state, askOwner(ASK))).toEqual([])
    expect(formTakes(state, askOwner(OTHER))).toHaveLength(1)
  })

  it("is in no file the morning run reads", () => {
    const state = answered(said(seeded(), note("v2")), {
      ...NO,
      voice: ["v2"],
    })
    const file = JSON.stringify(decisionsFile(state, "2026-12-29", AT))
    expect(file).not.toContain("v2")
  })

  it("of another answer, says no reason and still goes home", () => {
    const state = answered(said(seeded(), note("v1")), { answer: "done" })
    expect(state.log.at(-1)).not.toHaveProperty("voice")
    expect(out(state)).toEqual([["v1", "jobs-answer", ASK]])
    // Put aside for later, it waits in its form.
    const later = answered(said(seeded(), note("v1")), { answer: "later" })
    expect(out(later)).toEqual([])
    expect(formTakes(later, askOwner(ASK))).toHaveLength(1)
  })

  it("never answered, goes home once the ask waits on me no more and days have passed", () => {
    const giveUp = (
      state: JobsState,
      today: string,
      inUse: ReadonlyArray<string> = []
    ): ReadonlyArray<unknown> =>
      out(step(state, { type: "forms-given-up", today, inUse: new Set(inUse) }))
    const open = said(seeded(), note("v1"))
    expect(giveUp(open, "2027-02-01")).toEqual([])
    const settled: JobEvent = EventSchema.parse({
      id: `booking-${ASK}-18f0000000000099`,
      at: AT,
      type: "step-booking",
      outcomeId: ASK,
      source: "mail",
      says: "cancelled",
    })
    const closed = step(open, {
      type: "home-record",
      events: [settled],
      whole: false,
    })
    expect(giveUp(closed, "2026-12-30")).toEqual([])
    expect(giveUp(closed, "2027-02-01", [askOwner(ASK)])).toEqual([])
    expect(giveUp(closed, "2027-02-01")).toEqual([["v1", "jobs-answer", ASK]])
  })

  it("is refused past what home takes, and an answer without one still reads", () => {
    const many = Array.from({ length: MAX_ANSWER_VOICE + 1 }, (_, i) =>
      String(i)
    )
    const state = seeded()
    expect(answered(state, { ...NO, voice: many })).toBe(state)
    expect(answered(state, { ...NO, voice: many.slice(1) })).not.toBe(state)
    expect(answered(state, NO).log.at(-1)).not.toHaveProperty("voice")
  })
})
