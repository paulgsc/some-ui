import { MAX_ANSWER_NOTE } from "@some-ui/job-desk"
import { describe, expect, it } from "vitest"

import type { Course } from "@/lib/jobs/course"
import {
  applicationsOf,
  courseOf,
  noticeBoard,
  standingAnswers,
  waitingReplies,
} from "@/lib/jobs/course"
import { kitOf } from "@/lib/jobs/digests"
import type {
  Draft,
  JobEvent,
  JobsState,
  Outcome,
  PickRef,
  VoiceNote,
} from "@/lib/jobs/model"
import { DIGESTS_KEPT, EMPTY, RUNS_KEPT, step } from "@/lib/jobs/model"
import { untouchedReported } from "@/lib/jobs/sent"
import {
  decisionOf,
  openOf,
  progressOf,
  standingOf,
  timedMinutes,
} from "@/lib/jobs/standing"
import { EventSchema } from "@/lib/jobs/stored"
import {
  draftVoice,
  formTakes,
  pickOwner,
  SCOUT_OWNER,
} from "@/lib/jobs/voice-forms"

import { digest, OPENED_AT, run } from "./fixture"

const DAY = "2026-10-18"
const D = digest(DAY)
const [SW, AD] = D.picks
const ref = (p = SW): PickRef => ({
  day: DAY,
  pickId: p.id,
  fingerprint: p.fingerprint,
})

let n = 0
function record(state: JobsState, event: Draft): JobsState {
  n += 1
  return step(state, {
    type: "record",
    event,
    stamp: {
      id: `e${n}`,
      // A second apart, from 15:00, so a long file never runs out of minutes.
      at: new Date(Date.UTC(2026, 9, 18, 15, 0, n)).toISOString(),
    },
  })
}

const opened = step(EMPTY, { type: "opened", digest: D, at: OPENED_AT })

describe("step", () => {
  it("refuses an event for a pick it hasn't opened, or a step before taking", () => {
    expect(record(EMPTY, { type: "taken", ...ref() })).toBe(EMPTY)
    expect(record(opened, { type: "resume-ready", ...ref() })).toBe(opened)
    expect(
      record(opened, { type: "taken", ...ref(), fingerprint: "a|b|c" })
    ).toBe(opened)
  })

  it("keeps the newest digests and every one the record names, one per day", () => {
    const first = digest("2026-09-01")
    const [pick] = first.picks
    let state = step(EMPTY, { type: "opened", digest: first, at: OPENED_AT })
    state = record(state, {
      type: "taken",
      day: first.day,
      pickId: pick.id,
      fingerprint: pick.fingerprint,
    })
    for (let i = 2; i <= DIGESTS_KEPT + 3; i += 1) {
      const day = `2026-09-${String(i).padStart(2, "0")}`
      // No picks, so none holds a queue slot.
      state = step(state, {
        type: "opened",
        digest: { ...digest(day), picks: [] },
        at: OPENED_AT,
      })
    }
    state = step(state, {
      type: "opened",
      digest: { ...digest("2026-09-05"), picks: [] },
      at: OPENED_AT,
    })
    expect(state.digests).toHaveLength(DIGESTS_KEPT + 1)
    expect(state.digests[0].day).toBe("2026-09-01")
    expect(state.digests.filter((d) => d.day === "2026-09-05")).toHaveLength(1)
    expect(state.current).toBe("2026-09-05")
    expect(applicationsOf(state).map((a) => a.day)).toEqual(["2026-09-01"])
  })

  it("keeps a digest whose picks still hold queue slots, however many follow", () => {
    const old = digest("2026-08-01")
    let state = step(EMPTY, { type: "opened", digest: old, at: OPENED_AT })
    // Taken, so they never lapse.
    for (const p of old.picks) {
      state = record(state, {
        type: "taken",
        day: old.day,
        pickId: p.id,
        fingerprint: p.fingerprint,
      })
    }
    for (let i = 1; i <= DIGESTS_KEPT + 2; i += 1) {
      const day = `2026-09-${String(i).padStart(2, "0")}`
      state = step(state, {
        type: "opened",
        digest: { ...digest(day), picks: [] },
        at: OPENED_AT,
      })
    }
    expect(state.digests[0].day).toBe("2026-08-01")
    expect(openOf(state, DAY).filter((o) => o.day === old.day)).toHaveLength(2)
  })

  it("lets go of a digest whose picks all lapsed, once newer ones fill the phone, read or not (J5)", () => {
    const old = digest("2026-08-01")
    let state = step(EMPTY, {
      type: "opened",
      digest: old,
      at: "2026-08-01T15:00:00Z",
    })
    state = record(state, {
      type: "read",
      day: old.day,
      pickId: old.picks[0].id,
      fingerprint: old.picks[0].fingerprint,
    })
    expect(state.log).toHaveLength(1)
    for (let i = 1; i <= DIGESTS_KEPT + 2; i += 1) {
      const day = `2026-09-${String(i).padStart(2, "0")}`
      state = step(state, {
        type: "opened",
        digest: { ...digest(day), picks: [] },
        at: OPENED_AT,
      })
    }
    expect(state.digests.map((d) => d.day)).not.toContain("2026-08-01")
  })

  it("keeps a digest that redrafts an open pick, however many follow", () => {
    const first = digest("2026-08-01")
    const [pick] = first.picks
    let state = step(EMPTY, { type: "opened", digest: first, at: OPENED_AT })
    // A redraft comes of a fit note, which only a pick I took has.
    state = record(state, {
      type: "taken",
      day: first.day,
      pickId: pick.id,
      fingerprint: pick.fingerprint,
    })
    state = step(state, {
      type: "opened",
      digest: {
        ...digest("2026-08-02"),
        picks: [],
        redrafts: [
          {
            day: first.day,
            pickId: pick.id,
            fit: ["e1"],
            coverLetter: "Redrafted.",
            questions: [],
          },
        ],
      },
      at: OPENED_AT,
    })
    for (let i = 1; i <= DIGESTS_KEPT + 2; i += 1) {
      const day = `2026-09-${String(i).padStart(2, "0")}`
      state = step(state, {
        type: "opened",
        digest: { ...digest(day), picks: [] },
        at: OPENED_AT,
      })
    }
    expect(state.digests.map((d) => d.day).slice(0, 2)).toEqual([
      "2026-08-01",
      "2026-08-02",
    ])
    expect(kitOf(state, first.day, pick).redraftedOn).toBe("2026-08-02")
  })

  it("keeps an old digest as it is opened, though its picks all lapsed", () => {
    let state = EMPTY
    for (let i = 1; i <= DIGESTS_KEPT + 2; i += 1) {
      const day = `2026-09-${String(i).padStart(2, "0")}`
      state = step(state, {
        type: "opened",
        digest: { ...digest(day), picks: [] },
        at: OPENED_AT,
      })
    }
    state = step(state, {
      type: "opened",
      digest: digest("2026-08-01"),
      at: OPENED_AT,
    })
    expect(state.current).toBe("2026-08-01")
    expect(state.digests.map((d) => d.day)).toContain("2026-08-01")
    const [first] = digest("2026-08-01").picks
    expect(standingOf(state, "2026-08-01", first.id, DAY).kind).toBe("lapsed")
  })

  it("archives together or not at all", () => {
    const events = [AD, SW].map((p, i) => ({
      event: { type: "archived" as const, ...ref(p) },
      stamp: { id: `all${i}`, at: OPENED_AT },
    }))
    const both = step(opened, { type: "record-all", events })
    expect(both.log.map((e) => e.id)).toEqual(["all0", "all1"])
    const bad = [
      ...events,
      { ...events[0], event: { ...events[0].event, fingerprint: "a|b|c" } },
    ]
    expect(step(opened, { type: "record-all", events: bad })).toBe(opened)
  })

  it("refuses a debrief job-desk would refuse, and takes one that leaves minutes and friction unsaid", () => {
    const taken = record(opened, { type: "taken", ...ref() })
    const debrief = (
      minutes: number | null,
      friction: number | null = 3
    ): Draft => ({
      type: "debrief",
      ...ref(),
      minutes,
      friction,
      chips: [],
      what: "",
      voice: [],
      result: "submitted",
    })
    expect(record(taken, debrief(1_440))).toBe(taken)
    expect(record(taken, debrief(0))).toBe(taken)
    expect(record(taken, debrief(45, 6))).toBe(taken)
    expect(record(taken, debrief(45)).log).toHaveLength(2)
    expect(record(taken, debrief(null, null)).log).toHaveLength(2)
  })

  it("takes a reading of any opened pick, taken or not, and moves nothing", () => {
    const read = record(opened, { type: "read", ...ref() })
    expect(read.log).toHaveLength(1)
    expect(decisionOf(read, ref().day, ref().pickId)).toBeNull()
    expect(progressOf(read, ref().day, ref().pickId)).toEqual(
      progressOf(opened, ref().day, ref().pickId)
    )
  })

  it("refuses what home would refuse to keep", () => {
    const pass = (note: string): Draft => ({
      type: "passed",
      ...ref(),
      reasons: [],
      note,
      voice: [],
    })
    expect(record(opened, pass("x".repeat(2_001)))).toBe(opened)
    expect(record(opened, pass("x".repeat(2_000))).log).toHaveLength(1)
    const scout = (url: string): Draft => ({
      type: "scout",
      scout: {
        id: "sc-a1b2c3",
        url,
        track: "software",
        family: null,
        title: "SRE",
        why: "",
        postingText: null,
      },
      voice: [],
    })
    expect(record(opened, scout("HTTPS://www.indeed.com/x"))).toBe(opened)
    expect(record(opened, scout("https://www.indeed.com/x")).log).toHaveLength(
      1
    )
  })

  it("sets a draft's voice note aside, kept, and never one the record names (D3)", () => {
    const note = (id: string): VoiceNote => ({
      id,
      mimeType: "audio/webm",
      durationMs: 2000,
      owner: "o",
    })
    let state = step(opened, { type: "voice-kept", note: note("v1") })
    state = step(state, { type: "voice-kept", note: note("v2") })
    state = record(state, {
      type: "passed",
      ...ref(),
      reasons: [],
      note: "",
      voice: ["v1"],
    })
    const at = "2026-11-01T09:15:00.000Z"
    state = step(state, { type: "voice-set-aside", id: "v1", at })
    state = step(state, { type: "voice-set-aside", id: "v2", at })
    // A second Let go moves nothing: the first time stands (MIC2).
    state = step(state, {
      type: "voice-set-aside",
      id: "v2",
      at: "2026-11-02T00:00:00.000Z",
    })
    expect(state.voice.map((v) => [v.id, v.standing, v.setAsideAt])).toEqual([
      ["v1", undefined, undefined],
      ["v2", "set-aside", at],
    ])
    expect(draftVoice(state, "o")).toEqual([])
    expect(formTakes(state, "o")).toMatchObject([
      {
        id: "v2",
        answers: "o",
        standing: "set-aside",
        kept: { place: "phone" },
      },
    ])
  })

  it("keeps the draft's note a Redo records again, out of the draft (D2)", () => {
    const note = (id: string): VoiceNote => ({
      id,
      mimeType: "audio/webm",
      durationMs: 2000,
      owner: "o",
    })
    let state = step(opened, { type: "voice-kept", note: note("v1") })
    state = step(state, {
      type: "voice-kept",
      note: note("v2"),
      supersedes: "v1",
    })
    expect(state.voice.map((v) => [v.id, v.standing])).toEqual([
      ["v1", "earlier"],
      ["v2", undefined],
    ])
    expect(draftVoice(state, "o").map((v) => v.id)).toEqual(["v2"])
  })

  it("files the form's notes out of the draft with the event that records it, so the next draft starts with none (#2443)", () => {
    const owner = pickOwner(DAY, SW.id, "pass")
    const note = (id: string): VoiceNote => ({
      id,
      mimeType: "audio/webm",
      durationMs: 2000,
      owner,
    })
    let state = step(opened, { type: "voice-kept", note: note("v1") })
    state = step(state, {
      type: "voice-kept",
      note: note("v2"),
      supersedes: "v1",
    })
    state = record(state, {
      type: "passed",
      ...ref(),
      reasons: [],
      note: "",
      voice: draftVoice(state, owner).map(({ id }) => id),
    })
    expect(formTakes(state, owner)).toEqual([])
    expect(state.voice.find((v) => v.id === "v1")?.filed).toEqual({
      ref: `${DAY}:${SW.id}`,
      at: expect.any(String),
    })
    expect(state.voice.find((v) => v.id === "v2")?.filed).toBeUndefined()
  })
})

describe("the notes of a form given up on (#2443)", () => {
  const owner = pickOwner(DAY, SW.id, "fit")
  const said = (id: string, at?: string, of = owner): VoiceNote => ({
    id,
    mimeType: "audio/webm",
    durationMs: 2000,
    owner: of,
    ...(at === undefined ? {} : { at }),
  })
  const EARLY = "2026-10-18T17:00:00Z"
  const keep = (state: JobsState, ...notes: Array<VoiceNote>): JobsState =>
    notes.reduce(
      (next, note) => step(next, { type: "voice-kept", note }),
      state
    )
  const giveUp = (
    state: JobsState,
    today: string,
    inUse: ReadonlyArray<string> = []
  ): JobsState =>
    step(state, {
      type: "forms-given-up",
      today,
      inUse: new Set(inUse),
    })
  const filed = (state: JobsState): Array<string> =>
    state.voice.flatMap((note) => (note.filed === undefined ? [] : [note.id]))

  /** Each way a pick stands, and whether its unrecorded notes go. */
  const stands: Record<
    ReturnType<typeof standingOf>["kind"],
    { steps: ReadonlyArray<Draft>; goes: boolean }
  > = {
    open: { steps: [{ type: "taken", ...ref() }], goes: false },
    lapsed: { steps: [], goes: true },
    passed: {
      steps: [{ type: "passed", ...ref(), reasons: [], note: "", voice: [] }],
      goes: true,
    },
    archived: { steps: [{ type: "archived", ...ref() }], goes: true },
    done: {
      steps: [
        { type: "taken", ...ref() },
        { type: "apply-opened", ...ref() },
        {
          type: "debrief",
          ...ref(),
          result: "submitted",
          minutes: 1,
          friction: null,
          chips: [],
          what: "",
          voice: [],
        },
      ],
      goes: true,
    },
  }

  it.each(Object.entries(stands))(
    "go home under the pick once it is %s and they have waited, in the draft or out of it",
    (kind, { steps, goes }) => {
      let state = steps.reduce(record, opened)
      state = keep(state, said("draft", EARLY), said("aside", EARLY))
      state = step(state, {
        type: "voice-set-aside",
        id: "aside",
        at: EARLY,
      })
      expect(standingOf(state, DAY, SW.id, "2026-10-21").kind).toBe(kind)
      const after = giveUp(state, "2026-10-21")
      expect(filed(after)).toEqual(goes ? ["draft", "aside"] : [])
      expect(formTakes(after, owner)).toHaveLength(goes ? 0 : 2)
      if (!goes) return
      expect(after.voice[0]?.filed).toEqual({
        ref: `${DAY}:${SW.id}`,
        at: EARLY,
      })
      // Once is all: another day finds nothing to do.
      expect(giveUp(after, "2026-10-29")).toBe(after)
    }
  )

  it("leaves all of a form said in lately or typed in, one an event names and the scout's, and takes one kept before the phone noted when", () => {
    const pass = pickOwner(DAY, SW.id, "pass")
    let state = keep(
      opened,
      said("old"),
      said("other", EARLY, pickOwner(DAY, SW.id, "debrief")),
      said("late", "2026-10-20T17:00:00Z"),
      said("named", EARLY, pass),
      said("scout", EARLY, SCOUT_OWNER)
    )
    state = record(state, {
      type: "passed",
      ...ref(),
      reasons: [],
      note: "",
      voice: ["named"],
    })
    // Passed, but none has waited long enough yet.
    expect(giveUp(state, "2026-10-20")).toBe(state)
    // One said lately keeps the older one beside it.
    expect(filed(giveUp(state, "2026-10-21"))).toEqual(["other"])
    expect(filed(giveUp(state, "2026-10-23"))).toEqual(["old", "other", "late"])
    expect(filed(giveUp(state, "2026-10-23", [owner]))).toEqual(["other"])
  })
})

describe("a voice note of the scout form", () => {
  it("is filed with my own scout, never with a suggested job's posting I pasted", () => {
    const aside = step(
      step(opened, {
        type: "voice-kept",
        note: {
          id: "mine",
          mimeType: "audio/webm",
          durationMs: 1,
          owner: SCOUT_OWNER,
        },
      }),
      { type: "voice-set-aside", id: "mine", at: "2026-10-18T16:00:00Z" }
    )
    const filedBy = (suggestionId?: string): unknown =>
      record(aside, {
        type: "scout",
        voice: [],
        scout: {
          id: "sc",
          track: "software",
          family: null,
          postingText: null,
          url: "https://jobs.example/1",
          title: "Porter",
          why: "",
          ...(suggestionId === undefined ? {} : { suggestionId }),
        },
      }).voice[0].filed?.ref
    expect(filedBy("mail-a")).toBeUndefined()
    expect(filedBy()).toBe("sc")
  })
})

describe("a file home refused", () => {
  it("is kept by what it said, the last of each kind, and an earlier build's by name let go", () => {
    const refuse = (
      state: JobsState,
      kind: "decisions" | "scouts",
      says: string
    ): JobsState => step(state, { type: "file-refused", kind, says })
    const named = {
      ...EMPTY,
      home: { ...EMPTY.home, refusedFiles: ["scouts-20261018T145200.json"] },
    }
    const refused = refuse(refuse(named, "scouts", "a"), "decisions", "b")
    expect(refused.home.refusedFiles).toEqual(["scouts@a", "decisions@b"])
    expect(refuse(refused, "scouts", "a")).toBe(refused)
    expect(refuse(refused, "scouts", "c").home.refusedFiles).toEqual([
      "decisions@b",
      "scouts@c",
    ])
  })

  it("forgets what home refused once under each other version of home (RFA1)", () => {
    const log = record(opened, { type: "taken", ...ref() })
    const id = log.log[0]?.id ?? ""
    const refuse = (state: JobsState): JobsState =>
      step(
        step(state, {
          type: "home-answered",
          held: [],
          refused: [{ id, why: "x" }],
        }),
        { type: "file-refused", kind: "decisions", says: "1" }
      )
    const before = refuse(log)
    const heard = step(before, { type: "home-is", version: "43" })
    expect(heard.home).toMatchObject({
      refused: [],
      refusedFiles: [],
      refusedBy: "43",
    })
    expect(heard.log).toBe(before.log)
    const again = refuse(heard)
    expect(step(again, { type: "home-is", version: "43" })).toBe(again)
    expect(again.home.refused).toHaveLength(1)
    expect(step(again, { type: "home-is", version: "44" }).home).toMatchObject({
      refused: [],
      refusedFiles: [],
    })
  })
})

describe("progressOf", () => {
  it("walks the five steps from the log", () => {
    let state = opened
    expect(progressOf(state, DAY, SW.id)).toEqual({ kind: "open", step: 0 })
    state = record(state, { type: "taken", ...ref() })
    expect(progressOf(state, DAY, SW.id)).toEqual({ kind: "open", step: 2 })
    state = record(state, { type: "resume-ready", ...ref() })
    expect(progressOf(state, DAY, SW.id)).toEqual({ kind: "open", step: 3 })
    state = record(state, { type: "apply-opened", ...ref() })
    expect(progressOf(state, DAY, SW.id)).toEqual({ kind: "open", step: 4 })
    state = record(state, {
      type: "debrief",
      ...ref(),
      minutes: 20,
      friction: 3,
      chips: [],
      what: "",
      voice: [],
      result: "submitted",
    })
    expect(progressOf(state, DAY, SW.id)).toEqual({
      kind: "done",
      result: "submitted",
    })
    expect(applicationsOf(state).map((a) => a.key)).toEqual([`${DAY}/${SW.id}`])
    expect(progressOf(state, DAY, AD.id)).toEqual({ kind: "open", step: 0 })

    // Passed, then taken again: a new attempt, which the old debrief isn't.
    state = record(state, {
      type: "passed",
      ...ref(),
      reasons: ["pay"],
      note: "",
      voice: [],
    })
    state = record(state, { type: "taken", ...ref() })
    expect(progressOf(state, DAY, SW.id)).toEqual({ kind: "open", step: 2 })
  })
})

describe("courseOf", () => {
  const asks = (course: Course): ReadonlyArray<Outcome> =>
    course.owed.map((o) => o.event)
  const dayOf = (at: Date): string => at.toISOString().slice(0, 10)
  const debriefed = (result: "submitted" | "gave-up" | "closed"): JobsState =>
    record(record(opened, { type: "taken", ...ref() }), {
      type: "debrief",
      ...ref(),
      minutes: 20,
      friction: 3,
      chips: [],
      what: "",
      voice: [],
      result,
    })
  const heard = (
    state: JobsState,
    event: Outcome,
    on = "2026-10-20"
  ): JobsState =>
    record(state, {
      type: "outcome",
      fingerprint: SW.fingerprint,
      event,
      on,
      note: "",
    })
  const course = (state: JobsState, today = "2026-10-20"): Course => {
    const [application] = applicationsOf(state)
    return courseOf(state, application, today, dayOf)
  }

  it("offers nothing before the debrief, nor for one never sent", () => {
    const taken = record(opened, { type: "taken", ...ref() })
    expect(course(taken)).toEqual({ kind: "applying", owed: [] })
    expect(course(debriefed("gave-up"))).toEqual({
      kind: "unsent",
      result: "gave-up",
      owed: [],
    })
  })

  it("reads two outcomes of one day by when each happened", () => {
    // I record an interview in the evening; the morning's rejection home
    // read from mail reaches the phone after it.
    const interview = step(debriefed("submitted"), {
      type: "record",
      event: {
        type: "outcome",
        fingerprint: SW.fingerprint,
        event: "interview",
        on: "2026-10-21",
        note: "",
      },
      stamp: { id: "evening", at: "2026-10-21T20:00:00Z" },
    })
    const late = step(interview, {
      type: "home-record",
      whole: false,
      lacks: 0,
      events: [
        {
          id: "mail-2",
          at: "2026-10-21T08:00:00Z",
          type: "outcome",
          fingerprint: SW.fingerprint,
          event: "rejected",
          on: "2026-10-21",
          note: "A rejection by email",
          source: "mail",
        },
      ],
    })
    expect(course(late, "2026-10-22")).toMatchObject({
      kind: "waiting",
      reached: "interview",
    })
  })

  it("reads outcomes by the day each happened, not when the phone heard of it", () => {
    const interview = heard(debriefed("submitted"), "interview", "2026-10-22")
    // Home read an older rejection from mail, and the phone hears of it later.
    const late = step(interview, {
      type: "home-record",
      whole: false,
      lacks: 0,
      events: [
        {
          id: "mail-1",
          at: "2026-10-23T09:00:00.000Z",
          type: "outcome",
          fingerprint: SW.fingerprint,
          event: "rejected",
          on: "2026-10-21",
          note: "A rejection by email",
          source: "mail",
        },
      ],
    })
    expect(course(late, "2026-10-23")).toMatchObject({
      kind: "waiting",
      reached: "interview",
    })
  })

  it("stands by what came since it was sent, and still shows an ask from before (JT3)", () => {
    const earlier = heard(debriefed("submitted"), "rejected", "2026-10-17")
    expect(course(earlier)).toMatchObject({ kind: "waiting", reached: null })
    const asked = heard(debriefed("submitted"), "screen", "2026-10-17")
    expect(course(asked)).toMatchObject({ kind: "waiting", reached: null })
    expect(asks(course(asked))).toEqual(["screen"])
    // Nor is it said to have gone unanswered while that waits.
    expect(course(asked, "2026-12-30")).toMatchObject({
      next: expect.not.arrayContaining(["no-reply-30d"]),
    })
  })

  it("waits on what lies ahead, and says no reply only after thirty days of none", () => {
    const sent = debriefed("submitted")
    expect(course(sent)).toEqual({
      kind: "waiting",
      since: DAY,
      reached: null,
      next: ["viewed", "reply", "screen", "interview", "offer", "rejected"],
      owed: [],
    })
    expect(course(sent, "2026-11-17")).toMatchObject({
      next: expect.arrayContaining(["no-reply-30d"]),
    })
    const viewed = heard(sent, "viewed")
    expect(course(viewed, "2026-11-17")).toMatchObject({
      reached: "viewed",
      next: [
        "reply",
        "screen",
        "interview",
        "offer",
        "rejected",
        "no-reply-30d",
      ],
    })
    const screened = heard(viewed, "screen")
    expect(course(screened, "2026-11-17")).toEqual({
      kind: "waiting",
      since: DAY,
      reached: "screen",
      next: ["interview", "offer", "rejected"],
      owed: [
        {
          id: applicationsOf(screened)[0].outcomes[1].id,
          event: "screen",
          on: "2026-10-20",
        },
      ],
    })
  })

  it("takes back an outcome said by mistake, as if it was never said", () => {
    const rejected = heard(
      heard(debriefed("submitted"), "screen"),
      "rejected",
      "2026-10-30"
    )
    const [screen, rejection] = applicationsOf(rejected)[0].outcomes
    expect(
      record(rejected, { type: "outcome-withdrawn", outcomeId: "nope" })
    ).toBe(rejected)
    const back = record(rejected, {
      type: "outcome-withdrawn",
      outcomeId: rejection.id,
    })
    expect(
      record(back, { type: "outcome-withdrawn", outcomeId: rejection.id })
    ).toBe(back)
    expect(applicationsOf(back)[0].outcomes).toEqual([screen])
    expect(course(back)).toMatchObject({ kind: "waiting", reached: "screen" })
  })

  it("waits on me until I say I did my part, and again once they answer", () => {
    const screened = heard(debriefed("submitted"), "screen")
    const [screen] = applicationsOf(screened)[0].outcomes
    expect(asks(course(screened))).toEqual(["screen"])
    expect(
      record(screened, { type: "answered", outcomeId: "nope", answer: "done" })
    ).toBe(screened)
    const done = record(screened, {
      type: "answered",
      outcomeId: screen.id,
      answer: "done",
    })
    expect(course(done)).toMatchObject({ reached: "screen", owed: [] })
    // What they write back with waits on me again, a reply after a screen too.
    const asked = heard(done, "interview", "2026-10-31")
    expect(asks(course(asked))).toEqual(["interview"])
    const wrote = heard(done, "reply", "2026-10-30")
    expect(asks(course(wrote))).toEqual(["reply"])
    expect(course(wrote)).toMatchObject({ reached: "screen" })
    // A viewing or a rejection never waits on me, so neither can be answered.
    const viewed = heard(debriefed("submitted"), "viewed")
    const [view] = applicationsOf(viewed)[0].outcomes
    expect(course(viewed)).toMatchObject({ owed: [] })
    expect(
      record(viewed, { type: "answered", outcomeId: view.id, answer: "done" })
    ).toBe(viewed)
  })

  it("keeps every ask open until it is answered, settled, taken back or ended (C3078)", () => {
    const answer = (state: JobsState, outcomeId: string): JobsState =>
      record(state, { type: "answered", outcomeId, answer: "done" })
    const both = heard(
      heard(debriefed("submitted"), "screen", "2026-10-20"),
      "interview",
      "2026-10-21"
    )
    const [screen, interview] = applicationsOf(both)[0].outcomes
    expect(course(both)).toMatchObject({
      reached: "interview",
      owed: [
        { id: screen.id, event: "screen", on: "2026-10-20" },
        { id: interview.id, event: "interview", on: "2026-10-21" },
      ],
    })
    // Answering either leaves the other.
    expect(asks(course(answer(both, screen.id)))).toEqual(["interview"])
    expect(asks(course(answer(both, interview.id)))).toEqual(["screen"])
    // So does taking one back, or my mail settling it.
    expect(
      asks(
        course(
          record(both, { type: "outcome-withdrawn", outcomeId: interview.id })
        )
      )
    ).toEqual(["screen"])
    const settled = step(both, {
      type: "home-record",
      whole: false,
      lacks: 0,
      events: [
        {
          id: `step-${screen.id}`,
          at: "2026-10-25T08:00:00Z",
          type: "step-settled",
          outcomeId: screen.id,
          due: "2026-10-24",
          settled: "lapsed",
          source: "mail",
        },
      ],
    })
    expect(asks(course(settled))).toEqual(["interview"])
    // An offer ends the application, not what they still ask.
    const offered = heard(both, "offer", "2026-10-22")
    expect(course(offered)).toMatchObject({ kind: "ended", by: "offer" })
    expect(asks(course(offered))).toEqual(["screen", "interview", "offer"])
    // Nor does a silence said on the phone: they did write.
    expect(asks(course(heard(both, "no-reply-30d", "2026-10-23")))).toEqual([
      "screen",
      "interview",
    ])
    // A rejection ends every ask before it, and none that comes after.
    const ended = heard(both, "rejected", "2026-10-23")
    expect(asks(course(ended))).toEqual([])
    expect(asks(course(heard(ended, "reply", "2026-10-24")))).toEqual(["reply"])
  })

  it("keeps an answer's own words within what home takes", () => {
    const screened = heard(debriefed("submitted"), "screen")
    const [screen] = applicationsOf(screened)[0].outcomes
    const answer = (note: string): JobsState =>
      record(screened, {
        type: "answered",
        outcomeId: screen.id,
        answer: "no-go",
        reason: "timing",
        note,
      })
    expect(answer("x".repeat(MAX_ANSWER_NOTE + 1))).toBe(screened)
    // Counted by code points, as home counts: 500 emoji fit.
    expect(answer("🙂".repeat(MAX_ANSWER_NOTE))).not.toBe(screened)
  })

  it("ends on a rejection, a silence or an offer, until a later outcome says otherwise", () => {
    const screened = heard(debriefed("submitted"), "screen")
    const rejected = heard(screened, "rejected", "2026-10-30")
    expect(course(rejected)).toEqual({
      kind: "ended",
      since: DAY,
      by: "rejected",
      on: "2026-10-30",
      reached: "screen",
      next: ["interview", "offer"],
      owed: [],
    })
    expect(course(heard(rejected, "interview", "2026-10-31"))).toMatchObject({
      kind: "waiting",
      reached: "interview",
    })
    expect(course(heard(screened, "offer"))).toMatchObject({
      kind: "ended",
      by: "offer",
      next: ["rejected"],
    })
    const silent = heard(debriefed("submitted"), "no-reply-30d", "2026-11-17")
    expect(course(silent)).toMatchObject({
      kind: "ended",
      by: "no-reply-30d",
      next: ["viewed", "reply", "screen", "interview", "offer", "rejected"],
    })
  })
})

describe("timedMinutes (JB1)", () => {
  const T = Date.parse("2026-10-18T16:00:00Z")
  const minute = (m: number): Date => new Date(T + m * 60_000)
  const openAt = (state: JobsState, m: number): JobsState =>
    step(state, {
      type: "record",
      event: { type: "apply-opened", ...ref() },
      stamp: { id: `open${m}`, at: minute(m).toISOString() },
    })
  const taken = record(opened, { type: "taken", ...ref() })

  it("offers the time since the posting opened, and none past two hours", () => {
    expect(timedMinutes(taken, DAY, SW.id, minute(5))).toBeNull()
    const state = openAt(taken, 0)
    expect(timedMinutes(state, DAY, SW.id, minute(0))).toBe(1)
    expect(timedMinutes(state, DAY, SW.id, minute(25))).toBe(25)
    expect(timedMinutes(state, DAY, SW.id, minute(120))).toBe(120)
    expect(timedMinutes(state, DAY, SW.id, minute(121))).toBeNull()
  })

  it("times a reopened posting from the sitting's first open, and a new sitting afresh", () => {
    const reopened = openAt(openAt(taken, 0), 20)
    expect(timedMinutes(reopened, DAY, SW.id, minute(40))).toBe(40)
    // A glance an hour and more before applying is a sitting of its own.
    const glanced = openAt(openAt(taken, 0), 110)
    expect(timedMinutes(glanced, DAY, SW.id, minute(135))).toBe(25)
    const nextMorning = openAt(reopened, 16 * 60)
    expect(timedMinutes(nextMorning, DAY, SW.id, minute(16 * 60 + 9))).toBe(9)
  })
})

describe("an archived pick, as an earlier phone recorded it", () => {
  it("leaves the queue unreviewed, until a later decision replaces it", () => {
    let state = record(opened, { type: "taken", ...ref() })
    expect(openOf(state, DAY).map((o) => o.pick.id)).toEqual([SW.id, AD.id])

    state = record(state, { type: "archived", ...ref(AD) })
    expect(progressOf(state, DAY, AD.id)).toEqual({ kind: "archived" })
    expect(openOf(state, DAY).map((o) => o.pick.id)).toEqual([SW.id])
    expect(applicationsOf(state).map((a) => a.key)).toEqual([`${DAY}/${SW.id}`])

    state = record(state, { type: "taken", ...ref(AD) })
    expect(progressOf(state, DAY, AD.id)).toEqual({ kind: "open", step: 2 })
  })
})

describe("a pick left untouched (J5)", () => {
  it("lapses on its digest's day plus three, freeing its place", () => {
    expect(standingOf(opened, DAY, AD.id, "2026-10-20")).toEqual({
      kind: "open",
      step: 0,
    })
    expect(openOf(opened, "2026-10-20")).toHaveLength(2)
    expect(standingOf(opened, DAY, AD.id, "2026-10-21")).toEqual({
      kind: "lapsed",
      on: "2026-10-21",
    })
    expect(openOf(opened, "2026-10-21")).toEqual([])
  })

  it("never lapses once taken", () => {
    const taken = record(opened, { type: "taken", ...ref() })
    expect(openOf(taken, "2026-11-30").map((o) => o.pick.id)).toEqual([SW.id])
  })
})

describe("a fit note", () => {
  it("is kept only on a pick I took and haven't debriefed, and only when it says something", () => {
    const fit = (note: string): Draft => ({
      type: "fit-note",
      ...ref(),
      note,
      voice: [],
    })
    expect(record(opened, fit("I built it."))).toBe(opened)
    const taken = record(opened, { type: "taken", ...ref() })
    expect(record(taken, fit("  "))).toBe(taken)
    expect(record(taken, fit("\u0085"))).toBe(taken)
    expect(record(taken, fit("I built it.")).log.at(-1)).toEqual(
      expect.objectContaining({ type: "fit-note", note: "I built it." })
    )
    const debriefed = record(taken, {
      type: "debrief",
      ...ref(),
      minutes: 20,
      friction: 2,
      chips: [],
      what: "",
      voice: [],
      result: "submitted",
    })
    expect(record(debriefed, fit("Too late."))).toBe(debriefed)
  })
})

describe("kitOf", () => {
  it("shows the newest redraft of a pick in place of its own drafts", () => {
    const later = (day: string, coverLetter: string): typeof D => ({
      ...digest(day),
      redrafts: [
        { day: DAY, pickId: SW.id, fit: ["e1"], coverLetter, questions: [] },
      ],
    })
    expect(kitOf(opened, DAY, SW)).toEqual({ kit: SW.kit, redraftedOn: null })
    let state = step(opened, {
      type: "opened",
      digest: later("2026-10-19", "First redraft."),
      at: OPENED_AT,
    })
    state = step(state, {
      type: "opened",
      digest: later("2026-10-20", "Second redraft."),
      at: OPENED_AT,
    })
    const { kit, redraftedOn } = kitOf(state, DAY, SW)
    expect(redraftedOn).toBe("2026-10-20")
    expect(kit.coverLetter).toBe("Second redraft.")
    // A redraft that changes nothing is no redraft.
    const own = { ...SW, kit: { ...SW.kit, coverLetter: "Mine." } }
    const blank = {
      ...digest("2026-10-21"),
      redrafts: [
        {
          day: DAY,
          pickId: SW.id,
          fit: ["e1"],
          coverLetter: null,
          questions: [],
        },
      ],
    }
    state = step(state, { type: "opened", digest: blank, at: OPENED_AT })
    expect(kitOf(state, DAY, own)).toEqual({ kit: own.kit, redraftedOn: null })
    // A redrafted answer keeps the question as the pick's form asks it.
    const asked = {
      ...SW,
      kit: {
        ...SW.kit,
        questions: [{ label: "Why us?", required: true, draft: "Mine." }],
      },
    }
    const answered = {
      ...digest("2026-10-22"),
      redrafts: [
        {
          day: DAY,
          pickId: SW.id,
          fit: ["e1"],
          coverLetter: null,
          questions: [{ label: "Why us?", required: false, draft: "Theirs." }],
        },
      ],
    }
    state = step(state, { type: "opened", digest: answered, at: OPENED_AT })
    expect(kitOf(state, DAY, asked).kit.questions).toEqual([
      { label: "Why us?", required: true, draft: "Theirs." },
    ])
    expect(kitOf(state, DAY, AD)).toEqual({ kit: AD.kit, redraftedOn: null })
  })
})

describe("digests home holds (fetched)", () => {
  const FETCHED_AT = "2026-10-21T15:00:00Z"
  const fetch = (state: JobsState, ...days: Array<string>): JobsState =>
    step(state, {
      type: "fetched",
      digests: days.map((day) => digest(day)),
      at: FETCHED_AT,
    })
  const days = (state: JobsState): Array<string> =>
    state.digests.map((d) => d.day)

  it("keeps a digest for a new day and makes it the one Today shows", () => {
    const state = fetch(opened, "2026-10-19")
    expect(days(state)).toEqual([DAY, "2026-10-19"])
    expect(state.current).toBe("2026-10-19")
    expect(state.firstOpened).toEqual({
      [DAY]: OPENED_AT,
      "2026-10-19": FETCHED_AT,
    })
    expect(fetch(EMPTY, "2026-10-19").current).toBe("2026-10-19")
  })

  it("changes the digests, the day shown, when each came and when home answered, and nothing else", () => {
    const logged = record(opened, { type: "taken", ...ref() })
    const state = fetch(logged, "2026-10-19")
    const { digests: _d, current: _c, firstOpened: _f, ...rest } = state
    const { log, briefs, voice, home, carried, untouched, before } = logged
    expect(rest).toEqual({
      log,
      briefs,
      voice,
      home: { ...home, lookedAt: FETCHED_AT },
      carried,
      untouched,
      before,
    })
  })

  it("takes no digest for a day the phone holds", () => {
    const other = { ...digest(DAY), picks: [], seen: 99 }
    const state = step(opened, {
      type: "fetched",
      digests: [other],
      at: FETCHED_AT,
    })
    expect(state.digests).toBe(opened.digests)
    expect(state.digests[0]).toBe(D)
  })

  it("does not move the day Today shows back to an older one", () => {
    const state = fetch(opened, "2026-10-10")
    expect(days(state)).toEqual(["2026-10-10", DAY])
    expect(state.current).toBe(DAY)
    // Several at once: the newest of them leads.
    expect(fetch(EMPTY, "2026-10-12", "2026-10-14", "2026-10-13").current).toBe(
      "2026-10-14"
    )
  })

  it("lets go at once of a digest older than everything kept", () => {
    const bare = (day: string): typeof D => ({ ...digest(day), picks: [] })
    let full = EMPTY
    for (let i = 1; i <= DIGESTS_KEPT; i += 1) {
      const day = `2026-09-${String(i).padStart(2, "0")}`
      full = step(full, { type: "opened", digest: bare(day), at: OPENED_AT })
    }
    expect(
      step(full, {
        type: "fetched",
        digests: [bare("2026-08-01")],
        at: FETCHED_AT,
      })
    ).toEqual({ ...full, home: { ...full.home, lookedAt: FETCHED_AT } })
  })

  it("notes only that home answered when nothing is new", () => {
    expect(
      step(opened, { type: "fetched", digests: [], at: FETCHED_AT })
    ).toEqual({ ...opened, home: { ...opened.home, lookedAt: FETCHED_AT } })
    // The same day twice in one answer is taken once.
    expect(fetch(EMPTY, "2026-10-19", "2026-10-19").digests).toHaveLength(1)
  })

  it("keeps the runs' records home told, newest first, a week of them, and holds them when home tells none", () => {
    const told = Array.from({ length: RUNS_KEPT + 2 }, (_, i) =>
      run(`2026-10-${String(10 + i)}T14:52:07Z`)
    )
    const state = step(opened, {
      type: "fetched",
      digests: [],
      runs: told,
      at: FETCHED_AT,
    })
    expect(state.home.runs?.map((r) => r.startedAt)).toEqual(
      told
        .slice(-RUNS_KEPT)
        .reverse()
        .map((r) => r.startedAt)
    )
    const quiet = step(state, { type: "fetched", digests: [], at: FETCHED_AT })
    expect(quiet.home.runs).toBe(state.home.runs)
    expect(opened.home.runs).toBeNull()
  })

  it("counts a digest as new to the phone from when it was taken in", () => {
    const shared = record(opened, {
      type: "shared",
      kind: "decisions",
      day: "2026-10-20",
      file: "decisions-2026-10-20.json",
      through: 0,
      voice: [],
    })
    const sharedId = shared.log.find((e) => e.type === "shared")?.id ?? ""
    const arrived = record(shared, { type: "arrived", shareId: sharedId })
    // That share was made before the phone had the 19th, so it can't have
    // reported its picks; the 18th was open then.
    const state = step(arrived, {
      type: "fetched",
      digests: [digest("2026-10-19")],
      at: "2026-10-21T08:00:00Z",
    })
    expect(untouchedReported(state, DAY)).toBe(true)
    expect(untouchedReported(state, "2026-10-19")).toBe(false)
  })
})

describe("what home read from mail beyond a reply (C1940, C1942)", () => {
  const dayOf = (at: Date): string => at.toISOString().slice(0, 10)
  const APPLIED: JobEvent = {
    id: "mail-a1",
    at: "2026-10-19T18:00:00Z",
    type: "applied",
    fingerprint: "acme|data analyst|remote",
    company: "Acme",
    title: "Data Analyst",
    location: "Remote",
    board: "indeed",
    on: "2026-10-19",
    note: "Applied, by email",
    source: "mail",
  }
  const WAITING: JobEvent = {
    id: "mail-w1",
    at: "2026-10-20T18:00:00Z",
    type: "mail-waiting",
    company: "Bland",
    event: "interview",
    on: "2026-10-20",
    note: "An interview asked for by email",
    source: "mail",
  }
  const TIES: JobEvent = {
    id: "ties-b1",
    at: "2026-10-20T18:00:00Z",
    type: "mail-ties",
    on: "2026-10-20",
    role: null,
    cleaned: 1,
    sender: null,
    ties: [],
    source: "mail",
  }
  const fromHome = (
    state: JobsState,
    events: ReadonlyArray<JobEvent>
  ): JobsState =>
    step(state, { type: "home-record", whole: false, lacks: 0, events })

  it("lists an application read from a confirmation, sent the day it was, beside the picks", () => {
    const state = fromHome(record(opened, { type: "taken", ...ref() }), [
      APPLIED,
    ])
    const [mailed, picked] = applicationsOf(state)
    expect(mailed).toMatchObject({
      via: "mail",
      key: "mail/mail-a1",
      company: "Acme",
      title: "Data Analyst",
      board: "indeed",
      day: "2026-10-19",
    })
    expect(picked.via).toBe("pick")
    expect(courseOf(state, mailed, "2026-10-20", dayOf)).toEqual({
      kind: "waiting",
      since: "2026-10-19",
      reached: null,
      next: ["viewed", "reply", "screen", "interview", "offer", "rejected"],
      owed: [],
    })
  })

  it("matches a later reply to it by fingerprint, as to a pick", () => {
    const state = fromHome(EMPTY, [
      APPLIED,
      {
        id: "mail-r1",
        at: "2026-10-21T18:00:00Z",
        type: "outcome",
        fingerprint: "acme|data analyst|remote",
        event: "screen",
        on: "2026-10-21",
        note: "A screen or an assessment by email that waits on you",
        source: "mail",
      },
    ])
    const [mailed] = applicationsOf(state)
    expect(courseOf(state, mailed, "2026-10-22", dayOf)).toMatchObject({
      kind: "waiting",
      reached: "screen",
    })
  })

  it("lists one the phone also took once, as the pick", () => {
    const state = fromHome(record(opened, { type: "taken", ...ref() }), [
      { ...APPLIED, fingerprint: SW.fingerprint },
    ])
    expect(applicationsOf(state).map((a) => a.via)).toEqual(["pick"])
  })

  it("lists one read from mail when the pick of its posting was passed", () => {
    const passed = record(record(opened, { type: "taken", ...ref() }), {
      type: "passed",
      ...ref(),
      reasons: [],
      note: "",
      voice: [],
    })
    const state = fromHome(passed, [
      { ...APPLIED, fingerprint: SW.fingerprint },
    ])
    expect(applicationsOf(state).map((a) => a.via)).toEqual(["mail"])
  })

  it.each([APPLIED, WAITING, TIES])(
    "never lets the phone draft $type: only home records it",
    ({ id: _id, at: _at, ...draft }) => {
      expect(record(EMPTY, draft)).toBe(EMPTY)
    }
  )

  it("lists a reply that waits, and takes no withdrawal of it: answering is another event", () => {
    const state = fromHome(EMPTY, [WAITING])
    expect(waitingReplies(state.log).map((w) => w.id)).toEqual(["mail-w1"])
    const withdrawn = record(state, {
      type: "outcome-withdrawn",
      outcomeId: "mail-w1",
    })
    expect(withdrawn).toBe(state)
    expect(applicationsOf(state)).toEqual([])
  })

  it("names the board of a reply home read from a board's message notice, and none else (C2235)", () => {
    const notice = {
      ...WAITING,
      id: "mail-w2",
      event: "reply" as const,
      note: "A message on Indeed that waits on you",
    }
    const outcome: JobEvent = {
      id: "mail-r2",
      at: "2026-10-21T18:00:00Z",
      type: "outcome",
      fingerprint: "acme|data analyst|remote",
      event: "reply",
      on: "2026-10-21",
      note: "A message on LinkedIn that waits on you",
      source: "mail",
    }
    const state = fromHome(EMPTY, [WAITING, notice, outcome])
    expect(noticeBoard(state.log, "mail-w2")).toBe("indeed")
    expect(noticeBoard(state.log, "mail-r2")).toBe("linkedin")
    expect(noticeBoard(state.log, "mail-w1")).toBeNull()
    expect(noticeBoard(state.log, "nothing")).toBeNull()
  })

  it("lets a reply that waits go once my mail settled its step (JOBMAIL-ACT)", () => {
    const settled = {
      id: "step-mail-w1",
      at: "2026-12-13T10:00:00.000Z",
      type: "step-settled" as const,
      outcomeId: "mail-w1",
      due: "2026-12-12",
      settled: "lapsed" as const,
      source: "mail" as const,
    }
    expect(waitingReplies(fromHome(EMPTY, [WAITING, settled]).log)).toEqual([])
    const off = {
      id: "booking-mail-w1-b1",
      at: "2026-12-13T10:00:00.000Z",
      type: "step-booking" as const,
      outcomeId: "mail-w1",
      says: "cancelled" as const,
      source: "mail" as const,
    }
    expect(waitingReplies(fromHome(EMPTY, [WAITING, off]).log)).toEqual([])
  })

  it("keeps a reply that waits until I say I did my part, and takes a later answer", () => {
    const state = fromHome(EMPTY, [WAITING])
    const done = record(state, {
      type: "answered",
      outcomeId: "mail-w1",
      answer: "done",
    })
    expect(waitingReplies(done.log)).toEqual([])
    expect(done.log.map((e) => e.id)).toContain("mail-w1")
    // A reply is never taken back; a later answer is kept, and the newest stands.
    expect(
      record(done, { type: "outcome-withdrawn", outcomeId: "mail-w1" })
    ).toBe(done)
    const set = record(done, {
      type: "answered",
      outcomeId: "mail-w1",
      answer: "scheduled",
    })
    expect(standingAnswers(set.log).get("mail-w1")?.answer).toBe("scheduled")
    // A go is retired: read when kept, never recorded again. A day is a real one.
    for (const draft of [
      { answer: "go" },
      { answer: "go", readiness: "ready" },
      { answer: "scheduled", on: "2026-02-30" },
      { answer: "scheduled", on: "Friday" },
    ] as const) {
      expect(
        record(done, { type: "answered", outcomeId: "mail-w1", ...draft })
      ).toBe(done)
    }
  })
})

describe("an answer (`answered`, #3789)", () => {
  const stamp = { id: "a1", at: "2026-10-20T10:00:00.000Z" }
  const base = { ...stamp, type: "answered", outcomeId: "o1" } as const

  /** A log holding a screen, then `answers` given to it, in order. */
  const answeredLog = (
    ...answers: ReadonlyArray<Record<string, unknown>>
  ): ReadonlyArray<JobEvent> =>
    [
      {
        id: "o1",
        at: "2026-10-19T10:00:00.000Z",
        type: "outcome",
        fingerprint: "f",
        event: "screen",
        on: "2026-10-19",
        note: "",
      },
      ...answers.map((a) => ({ ...base, ...a })),
    ].map((e) => EventSchema.parse(e))

  it("lets the newest answer stand, by when it was given and then by id, keeping every one", () => {
    const log = answeredLog(
      { id: "a1", at: "2026-10-20T10:00:00.000Z", answer: "go" },
      {
        id: "a2",
        at: "2026-10-21T10:00:00.000Z",
        answer: "no-go",
        reason: "interview",
      }
    )
    expect(standingAnswers(log).get("o1")).toMatchObject({
      id: "a2",
      answer: "no-go",
      reason: "interview",
    })
    // Heard out of order, the newest still stands.
    expect(standingAnswers([...log].reverse()).get("o1")?.id).toBe("a2")
    // The same instant: the greater id stands.
    const tied = answeredLog(
      { id: "a9", at: "2026-10-20T10:00:00.000Z", answer: "go" },
      { id: "a3", at: "2026-10-20T10:00:00.000Z", answer: "done" }
    )
    expect(standingAnswers(tied).get("o1")?.id).toBe("a9")
  })

  it("lets no answer stand for an outcome taken back, while keeping it", () => {
    const log = [
      ...answeredLog({ answer: "done" }),
      EventSchema.parse({
        id: "w1",
        at: "2026-10-22T10:00:00.000Z",
        type: "outcome-withdrawn",
        outcomeId: "o1",
      }),
    ]
    expect(standingAnswers(log).size).toBe(0)
    expect(log.some((e) => e.type === "answered")).toBe(true)
  })

  it("reads each of scheduled, done, no-go and a retired go as home keeps them", () => {
    for (const event of [
      { ...base, answer: "scheduled", on: "2026-10-24" },
      { ...base, answer: "scheduled" },
      { ...base, answer: "done" },
      { ...base, answer: "go", readiness: "unsure" },
      { ...base, answer: "go" },
      { ...base, answer: "no-go", reason: "interview", note: "Not ready yet" },
    ]) {
      expect(EventSchema.parse(event)).toEqual(event)
    }
  })

  it("refuses a no-go that says no why, and an answer it doesn't know", () => {
    expect(EventSchema.safeParse({ ...base, answer: "no-go" }).success).toBe(
      false
    )
    expect(
      EventSchema.safeParse({ ...base, answer: "no-go", reason: "bored" })
        .success
    ).toBe(false)
    expect(EventSchema.safeParse({ ...base, answer: "maybe" }).success).toBe(
      false
    )
  })
})
