/**
 * Why I let an ask pass, said aloud (C3095): named by the answer, home's for
 * me alone, and in no file a run reads.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ASKS_NOW, REPLACED, seedRequests } from "@/test-support/jobs-asks"
import { jobsNotes } from "@/lib/home-link/voice-out"
import { decisionsFile } from "@/lib/jobs/files"
import type { JobEvent, JobsState, VoiceNote } from "@/lib/jobs/model"
import { step } from "@/lib/jobs/model"
import type { JobsPorts, JobsRuntime } from "@/lib/jobs/runtime"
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
    const file = decisionsFile(state, "2026-12-29", AT)
    if (file === null || !("json" in file)) throw new Error("no file")
    // The answer is in it, so the run writes no brief; nothing I said is.
    expect(file.json).toContain(ASK)
    expect(file.json).toContain("no-go")
    expect(file.json).not.toContain("v2")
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
      lacks: 0,
    })
    expect(giveUp(closed, "2026-12-30")).toEqual([])
    expect(giveUp(closed, "2027-02-01", [askOwner(ASK)])).toEqual([])
    expect(giveUp(closed, "2027-02-01")).toEqual([["v1", "jobs-answer", ASK]])
  })

  it("goes home too once a later ask took the place of its own", () => {
    const state = said(
      step(seeded(), {
        type: "home-record",
        events: [REPLACED],
        whole: false,
        lacks: 0,
      }),
      note("v1", REPLACED.id)
    )
    const given = step(state, {
      type: "forms-given-up",
      today: "2027-02-01",
      inUse: new Set(),
    })
    expect(out(given)).toEqual([["v1", "jobs-answer", REPLACED.id]])
  })

  describe("on the phone", () => {
    beforeEach(() => {
      vi.useFakeTimers({ now: Date.parse(AT) })
    })
    afterEach(() => {
      vi.useRealTimers()
    })
    const phone = (over: Partial<JobsPorts> = {}): JobsRuntime => {
      const jobs = createJobsRuntime(
        ports({ now: () => new Date(Date.now()), ...over })
      )
      seedRequests(jobs)
      return jobs
    }
    const say = async (jobs: JobsRuntime, redo?: string): Promise<string> => {
      jobs.voice.tap(askOwner(ASK), redo ?? null)
      await vi.advanceTimersByTimeAsync(3_000)
      jobs.voice.tap(askOwner(ASK))
      await vi.advanceTimersByTimeAsync(0)
      return jobs.getSnapshot().state.voice.at(-1)?.id ?? ""
    }
    const last = (jobs: JobsRuntime): unknown =>
      jobs.getSnapshot().state.log.at(-1)

    it("a no names what stands, never what was said again; another answer names none", async () => {
      const jobs = phone()
      const first = await say(jobs)
      const again = await say(jobs, first)
      expect(again).not.toBe(first)
      jobs.answerOutcome(ASK, { answer: "no-go", reason: "pay" })
      expect(last(jobs)).toMatchObject({ voice: [again] })
      const other = phone()
      await say(other)
      other.answerOutcome(ASK, { answer: "done" })
      expect(last(other)).not.toHaveProperty("voice")
    })

    it("a no is kept however many were said: the last as home takes them, the rest beside", async () => {
      const jobs = phone()
      for (let n = 0; n <= MAX_ANSWER_VOICE; n += 1) await say(jobs)
      const { voice } = jobs.getSnapshot().state
      expect(jobs.answerOutcome(ASK, { answer: "no-go", reason: "pay" })).toBe(
        true
      )
      expect(last(jobs)).toMatchObject({
        voice: voice.slice(1).map(({ id }) => id),
      })
      expect(out(jobs.getSnapshot().state)).toHaveLength(MAX_ANSWER_VOICE + 1)
    })

    it("owes the mark of one set aside as its own kind", async () => {
      const owed: Array<string> = []
      const jobs = phone({
        marks: {
          owe: (_id, _at, from): boolean => {
            owed.push(from)
            return true
          },
          unowe: () => undefined,
        },
      })
      jobs.voice.letGo(await say(jobs), "phone")
      expect(owed).toEqual(["jobs-answer"])
    })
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
