/**
 * A message behind a job board's login (#4715): from what I paste of it, kept
 * and filed for the run, to the draft that comes back, on every state the
 * record can be in between.
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import { BOARD_NOTICE_NOTES, MAX_ASKS, parseDecisions } from "@some-ui/job-desk"
import { describe, expect, it } from "vitest"

import { boardMessage } from "@/lib/jobs/board-message"
import { asksOf } from "@/lib/jobs/concerns"
import type { AskDraft } from "@/lib/jobs/drafts"
import { askDraftOrNone, draftOf } from "@/lib/jobs/drafts"
import { isFile } from "@/lib/jobs/files"
import type { JobEvent } from "@/lib/jobs/model"
import type { JobsRuntime } from "@/lib/jobs/runtime"
import { createJobsRuntime } from "@/lib/jobs/runtime"
import { askOwner } from "@/lib/jobs/voice-forms"

import { digest, ports } from "./fixture"

const ASK = "mail-n1"
const ASKS = "When could you start?"
const DRAFT: AskDraft = {
  form: "ask",
  open: null,
  day: "",
  note: "",
  wholeJob: false,
  openedOn: null,
  asks: null,
}
const notice: JobEvent = {
  id: ASK,
  at: "2026-12-12T18:00:00Z",
  type: "mail-waiting",
  event: "reply",
  on: "2026-12-12",
  note: BOARD_NOTICE_NOTES.indeed ?? "",
  company: "Acme",
  source: "mail",
}

/** A phone whose clock the test sets, holding the one notice. */
function phone(storage = inMemoryStorage()): {
  jobs: JobsRuntime
  clock: { now: string }
  on: (today: string) => ReturnType<typeof boardMessage>
  file: () => void
} {
  const clock = { now: "2026-12-12T20:00:00.000Z" }
  const jobs = createJobsRuntime(
    ports({
      storage,
      now: () => new Date(clock.now),
      dayOf: (at) => at.toISOString().slice(0, 10),
    })
  )
  jobs.keeping.merged([notice], true, 0)
  return {
    jobs,
    clock,
    on: (today) => boardMessage(jobs.getSnapshot().state, ASK, today),
    file: (): void => {
      const file = jobs.keeping.outgoing("decisions")
      if (!isFile(file)) throw new Error("nothing to file")
      jobs.keeping.filed("decisions", file)
    },
  }
}

const lastOf = (jobs: JobsRuntime): JobEvent => {
  const last = jobs.getSnapshot().state.log.at(-1)
  if (last === undefined) throw new Error("an empty log")
  return last
}

describe("boardMessage", () => {
  it("waits on this phone till home has the file, and is late two days from then, never from the paste (C3222)", () => {
    const p = phone()
    expect(p.on("2026-12-12")).toEqual({ is: "unread" })
    expect(p.jobs.readMessage(ASK, `  ${ASKS}\n`)).toBe(true)
    const asked = { is: "asked", asks: ASKS, on: "2026-12-12" }
    const unsent = { ...asked, isHome: false, isLate: false }
    expect(p.on("2026-12-12")).toEqual(unsent)
    // Away from home for a week, no wait for a draft has begun.
    expect(p.on("2026-12-19")).toEqual(unsent)
    p.clock.now = "2026-12-19T20:00:00.000Z"
    p.file()
    expect(p.on("2026-12-20")).toEqual({
      ...asked,
      isHome: true,
      isLate: false,
    })
    expect(p.on("2026-12-21")).toEqual({ ...asked, isHome: true, isLate: true })
  })

  it("counts by the file that has it, not one sent before it or of scouts", () => {
    const p = phone()
    p.jobs.addOutcome("acme|data analyst|remote", "viewed")
    p.file()
    p.jobs.readMessage(ASK, ASKS)
    expect(p.on("2026-12-13")).toMatchObject({ isHome: false })
    p.jobs.addScout(
      {
        url: "https://jobs.example/1",
        title: "t",
        why: "",
        postingText: null,
        track: "adjacent",
        family: "data",
      },
      []
    )
    const scouts = p.jobs.keeping.outgoing("scouts")
    if (!isFile(scouts)) throw new Error("no scouts to file")
    p.jobs.keeping.filed("scouts", scouts)
    expect(p.on("2026-12-13")).toMatchObject({ isHome: false })
    p.file()
    expect(p.on("2026-12-13")).toMatchObject({ isHome: true })
    // A later file moves nothing of when home first had it.
    p.clock.now = "2026-12-14T20:00:00.000Z"
    p.jobs.addOutcome("acme|data analyst|remote", "screen")
    p.file()
    expect(p.on("2026-12-14")).toMatchObject({ isLate: true })
  })

  it("takes another phone's paste as home's, late by the first file after it, whoever filed it", () => {
    const p = phone()
    const theirs = (type: "message-read" | "shared" | "arrived"): JobEvent => {
      if (type === "message-read")
        return {
          id: "m",
          at: "2026-12-12T20:00:00Z",
          type,
          outcomeId: ASK,
          asks: ASKS,
        }
      const at = "2026-12-17T20:00:00Z"
      if (type === "arrived") return { id: "a", at, type, shareId: "s" }
      return {
        id: "s",
        at,
        type,
        kind: "decisions",
        day: "2026-12-17",
        file: "decisions-2026-12-17.json",
        through: 9,
        voice: [],
      }
    }
    // One filed before it says nothing of it.
    p.clock.now = "2026-12-12T19:00:00.000Z"
    p.jobs.addOutcome("acme|data analyst|remote", "viewed")
    p.file()
    p.jobs.keeping.merged([theirs("message-read")], false, 0)
    expect(p.on("2026-12-20")).toMatchObject({ isHome: true, isLate: false })
    p.jobs.keeping.merged([theirs("shared"), theirs("arrived")], false, 0)
    expect(p.on("2026-12-18")).toMatchObject({ isLate: false })
    expect(p.on("2026-12-19")).toMatchObject({ isLate: true })
    // Another phone's file has nothing of a paste still on this one.
    const q = phone()
    q.jobs.readMessage(ASK, ASKS)
    q.jobs.keeping.merged([theirs("shared"), theirs("arrived")], false, 0)
    expect(q.on("2026-12-20")).toMatchObject({ isHome: false })
  })

  it("isn't late by a file this phone made before another's paste reached it", () => {
    const p = phone()
    p.clock.now = "2026-12-13T20:00:00.000Z"
    p.jobs.addOutcome("acme|data analyst|remote", "viewed")
    p.file()
    p.jobs.keeping.merged(
      [
        {
          id: "m",
          at: "2026-12-12T20:00:00Z",
          type: "message-read",
          outcomeId: ASK,
          asks: ASKS,
        },
      ],
      false,
      0
    )
    expect(p.on("2026-12-17")).toMatchObject({ isHome: true, isLate: false })
    p.clock.now = "2026-12-17T20:00:00.000Z"
    p.file()
    expect(p.on("2026-12-18")).toMatchObject({ isLate: false })
    expect(p.on("2026-12-19")).toMatchObject({ isLate: true })
  })

  it("isn't in a file that was on its way when I pasted it", () => {
    const p = phone()
    p.jobs.addOutcome("acme|data analyst|remote", "viewed")
    const going = p.jobs.keeping.outgoing("decisions")
    if (!isFile(going)) throw new Error("nothing to file")
    p.jobs.readMessage(ASK, ASKS)
    p.jobs.keeping.filed("decisions", going)
    expect(p.on("2026-12-20")).toMatchObject({ isHome: false })
    p.file()
    expect(p.on("2026-12-13")).toMatchObject({ isHome: true })
  })

  it("goes by when each was recorded, not by the log's order, and by the Pacific day", () => {
    const p = phone()
    // 21:00 in Los Angeles on the 12th, and in UTC the 13th.
    p.clock.now = "2026-12-13T05:00:00.000Z"
    p.jobs.readMessage(ASK, "Newest")
    p.file()
    expect(p.on("2026-12-13")).toMatchObject({ isLate: false })
    expect(p.on("2026-12-14")).toMatchObject({ isLate: true })
    p.jobs.keeping.merged(
      [
        {
          id: "m",
          at: "2026-12-12T19:00:00Z",
          type: "message-read",
          outcomeId: ASK,
          asks: "Older",
        },
      ],
      false,
      0
    )
    expect(p.on("2026-12-13")).toMatchObject({ asks: "Newest" })
    const q = phone()
    q.jobs.readMessage(ASK, "Newest")
    q.jobs.keeping.merged(
      [
        {
          id: "m",
          at: "2026-12-12T19:00:00Z",
          type: "message-read",
          outcomeId: ASK,
          asks: "Older",
        },
      ],
      false,
      0
    )
    const file = q.jobs.keeping.outgoing("decisions")
    if (!isFile(file)) throw new Error("no file")
    expect(JSON.parse(file.json)).toMatchObject({
      messages: [{ asks: "Newest" }],
    })
  })

  it("keeps the digest with its draft till I answer, however many come after", () => {
    const p = phone()
    p.jobs.readMessage(ASK, ASKS)
    const from = lastOf(p.jobs).id
    p.jobs.keeping.fetched([
      {
        ...digest("2026-12-13"),
        picks: [],
        replies: [{ outcomeId: ASK, from, draft: "Hi", lacks: [] }],
      },
    ])
    const more = (month: string): void => {
      for (let d = 1; d <= 28; d += 1)
        p.jobs.keeping.fetched([
          {
            ...digest(`2027-${month}-${String(d).padStart(2, "0")}`),
            picks: [],
          },
        ])
    }
    more("01")
    more("02")
    expect(p.on("2027-02-28")).toMatchObject({ is: "drafted", draft: "Hi" })
    p.jobs.answerOutcome(ASK)
    more("03")
    const days = p.jobs.getSnapshot().state.digests.map((d) => d.day)
    expect(days).not.toContain("2026-12-13")
  })

  it("counts no file filed before home's whole copy was read, which goes again (JR1)", () => {
    const p = phone()
    p.jobs.readMessage(ASK, ASKS)
    p.file()
    const { state } = p.jobs.getSnapshot()
    const unvouched = state.log.flatMap((e) =>
      e.type === "shared" ? [e.id] : []
    )
    expect(unvouched).toHaveLength(1)
    expect(
      boardMessage(
        { ...state, home: { ...state.home, unvouched } },
        ASK,
        "2026-12-20"
      )
    ).toMatchObject({ isHome: false, isLate: false })
  })

  it("moves its request to what I have in hand, with the step that is next", () => {
    const p = phone()
    const ask = (): unknown => {
      const { state, drafts } = p.jobs.getSnapshot()
      const [only] = asksOf(state, drafts, "2026-12-12")
      return [only.at, only.step]
    }
    expect(ask()).toEqual(["new", "read-on-board"])
    p.jobs.readMessage(ASK, ASKS)
    expect(ask()).toEqual(["started", "draft-coming"])
    p.jobs.keeping.fetched([
      {
        ...digest("2026-12-13"),
        replies: [
          { outcomeId: ASK, from: lastOf(p.jobs).id, draft: "Hi", lacks: [] },
        ],
      },
    ])
    expect(ask()).toEqual(["started", "send-draft"])
    p.jobs.answerOutcome(ASK, { answer: "later" })
    expect(ask()).toEqual(["later", "send-draft"])
  })

  it("says to read it there again when no draft came, or none could be written", () => {
    const p = phone()
    p.jobs.readMessage(ASK, ASKS)
    p.file()
    const stepOn = (today: string): unknown => {
      const { state, drafts } = p.jobs.getSnapshot()
      return asksOf(state, drafts, today)[0].step
    }
    expect(stepOn("2026-12-13")).toBe("draft-coming")
    expect(stepOn("2026-12-14")).toBe("read-on-board")
    p.jobs.keeping.fetched([
      {
        ...digest("2026-12-13"),
        replies: [
          {
            outcomeId: ASK,
            from: p.jobs.getSnapshot().state.log[1].id,
            draft: null,
            lacks: ["A"],
          },
        ],
      },
    ])
    expect(stepOn("2026-12-13")).toBe("read-on-board")
  })

  it("has the draft of the very paste it answers, and waits again for a newer one", () => {
    const p = phone()
    p.jobs.readMessage(ASK, ASKS)
    const replies = (from: string): void => {
      p.jobs.keeping.fetched([
        {
          ...digest("2026-12-13"),
          replies: [{ outcomeId: ASK, from, draft: null, lacks: ["The day"] }],
        },
      ])
    }
    const first = lastOf(p.jobs).id
    replies(first)
    expect(p.on("2026-12-20")).toEqual({
      is: "drafted",
      asks: ASKS,
      on: "2026-12-13",
      draft: null,
      lacks: ["The day"],
    })
    p.clock.now = "2026-12-14T20:00:00.000Z"
    p.jobs.readMessage(ASK, "And your rate?")
    expect(p.on("2026-12-14")).toMatchObject({
      is: "asked",
      asks: "And your rate?",
      on: "2026-12-14",
    })
  })

  it("is read from a day's own hours in Pacific time", () => {
    const p = phone()
    p.clock.now = "2026-12-13T05:00:00.000Z"
    p.jobs.readMessage(ASK, ASKS)
    expect(p.on("2026-12-12")).toMatchObject({ on: "2026-12-12" })
  })
})

describe("readMessage", () => {
  it("settles one that asked for nothing as done, with my words", () => {
    const p = phone()
    p.jobs.draft(askOwner(ASK), { ...DRAFT, note: "Hm", asks: "" })
    expect(p.jobs.readMessage(ASK, null)).toBe(true)
    expect(p.jobs.getSnapshot().state.log.slice(-2)).toMatchObject([
      { type: "message-read", outcomeId: ASK, asks: null },
      { type: "answered", outcomeId: ASK, answer: "done", note: "Hm" },
    ])
    expect(p.on("2026-12-12")).toEqual({ is: "unread" })
    expect(
      draftOf(p.jobs.getSnapshot().drafts, askOwner(ASK), "ask")
    ).toBeNull()
  })

  it("puts a paste I hadn't sent off in the record when I answer, and asks for no draft of it", () => {
    for (const [answer, isOver] of [
      [{ answer: "done" }, true],
      [{ answer: "scheduled" }, true],
      [{ answer: "later" }, false],
    ] as const) {
      const p = phone()
      p.jobs.draft(askOwner(ASK), { ...DRAFT, asks: ASKS })
      p.jobs.answerOutcome(ASK, answer)
      const { state, drafts } = p.jobs.getSnapshot()
      expect(state.log.slice(1).map((e) => e.type)).toEqual(
        isOver ? ["message-read", "answered"] : ["answered"]
      )
      const typed = draftOf(drafts, askOwner(ASK), "ask")?.asks ?? null
      expect(typed).toBe(isOver ? null : ASKS)
    }
  })

  it("records the paste and the answer together or not at all, the answer after it", () => {
    const base = inMemoryStorage()
    let room = Number.POSITIVE_INFINITY
    const p = phone({
      get length() {
        return base.length
      },
      key: (i: number) => base.key(i),
      getItem: (key: string) => base.getItem(key),
      removeItem: (key: string): void => base.removeItem(key),
      clear: (): void => base.clear(),
      setItem: (key: string, value: string): void => {
        if (value.length > room) throw new Error("full")
        base.setItem(key, value)
      },
    })
    const long = "a".repeat(5000)
    p.jobs.draft(askOwner(ASK), { ...DRAFT, asks: long })
    const log = JSON.stringify(p.jobs.getSnapshot().state).length
    room = log + 3000
    expect(p.jobs.answerOutcome(ASK)).toBe(false)
    expect(p.jobs.getSnapshot().problem).not.toBeNull()
    expect(p.jobs.getSnapshot().state.log).toHaveLength(1)
    expect(
      draftOf(p.jobs.getSnapshot().drafts, askOwner(ASK), "ask")?.asks
    ).toBe(long)
    room = Number.POSITIVE_INFINITY
    expect(p.jobs.answerOutcome(ASK)).toBe(true)
    const [, read, answered] = p.jobs.getSnapshot().state.log
    expect(Date.parse(answered.at)).toBeGreaterThan(Date.parse(read.at))
  })

  it("answers though what I typed is nothing home would keep", () => {
    const p = phone()
    p.jobs.draft(askOwner(ASK), { ...DRAFT, asks: "\u0085" })
    expect(p.jobs.answerOutcome(ASK)).toBe(true)
  })

  it("opens a form's draft from before there was a field", () => {
    const storage = inMemoryStorage()
    phone(storage).jobs.draft(askOwner(ASK), { ...DRAFT, note: "Hm" })
    let changed = 0
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i) ?? ""
      const raw = storage.getItem(key) ?? ""
      if (!raw.includes('"asks":null')) continue
      changed += 1
      storage.setItem(key, raw.replace(/,?"asks":null/, ""))
    }
    expect(changed).toBe(1)
    const { drafts } = phone(storage).jobs.getSnapshot()
    expect(draftOf(drafts, askOwner(ASK), "ask")).toEqual({
      ...DRAFT,
      note: "Hm",
    })
  })

  it("shuts the field once a paste is kept, and keeps the rest of what I began", () => {
    const p = phone()
    const drafted = (): AskDraft | null =>
      draftOf(p.jobs.getSnapshot().drafts, askOwner(ASK), "ask")
    p.jobs.draft(askOwner(ASK), { ...DRAFT, note: "Hm", asks: ASKS })
    expect(p.jobs.readMessage(ASK, ASKS)).toBe(true)
    expect(drafted()).toEqual({ ...DRAFT, note: "Hm" })
    p.jobs.draft(askOwner(ASK), { ...DRAFT, asks: ASKS })
    p.jobs.readMessage(ASK, ASKS)
    expect(drafted()).toBeNull()
  })

  it.each([
    ["nothing but space", ASK, " \n "],
    ["nothing home would leave", ASK, "\u0085"],
    ["one longer than home keeps", ASK, "a".repeat(MAX_ASKS + 1)],
    ["one of no ask it knows", "mail-else", ASKS],
  ])("refuses %s, and keeps what I typed", (_, id, asks) => {
    const p = phone()
    const typed = { ...DRAFT, asks }
    p.jobs.draft(askOwner(ASK), typed)
    expect(p.jobs.readMessage(id, asks)).toBe(false)
    expect(lastOf(p.jobs)).toEqual(notice)
    expect(draftOf(p.jobs.getSnapshot().drafts, askOwner(ASK), "ask")).toEqual(
      typed
    )
  })

  it("keeps one as long as home does", () => {
    expect(phone().jobs.readMessage(ASK, "a".repeat(MAX_ASKS))).toBe(true)
  })

  it("is still there, typed or kept, when the app starts again", () => {
    const storage = inMemoryStorage()
    const p = phone(storage)
    p.jobs.readMessage(ASK, ASKS)
    p.jobs.draft(askOwner(ASK), { ...DRAFT, asks: "And" })
    const { state, drafts } = phone(storage).jobs.getSnapshot()
    expect(boardMessage(state, ASK, "2026-12-12")).toMatchObject({ asks: ASKS })
    expect(draftOf(drafts, askOwner(ASK), "ask")?.asks).toBe("And")
  })
})

it("asks the phone's own home whether it takes one, and sends none where none can say", async () => {
  for (const says of [true, false]) {
    const jobs = createJobsRuntime(
      ports({ homeTakesMessages: () => Promise.resolve(says) })
    )
    expect(await jobs.keeping.takesMessages()).toBe(says)
  }
  expect(await createJobsRuntime(ports()).keeping.takesMessages()).toBe(false)
})

describe("askDraftOrNone", () => {
  it("is none only once nothing of it is left", () => {
    expect(askDraftOrNone(DRAFT)).toBeNull()
    const begun: ReadonlyArray<AskDraft> = [
      { ...DRAFT, open: "scheduled" },
      { ...DRAFT, day: "2026-12-13" },
      { ...DRAFT, note: "a" },
      { ...DRAFT, openedOn: "2026-12-12" },
      // An open field, though nothing is in it yet.
      { ...DRAFT, asks: "" },
    ]
    for (const draft of begun) {
      expect(askDraftOrNone(draft), JSON.stringify(draft)).toBe(draft)
    }
  })
})

describe("the file the morning run reads it from", () => {
  it("names the newest I read of each request, once", () => {
    const p = phone()
    p.jobs.keeping.merged([{ ...notice, id: "mail-n2" }], false, 0)
    p.jobs.readMessage(ASK, "First")
    p.clock.now = "2026-12-12T21:00:00.000Z"
    p.jobs.readMessage("mail-n2", "Other")
    p.jobs.readMessage(ASK, "Second")
    const second = lastOf(p.jobs)
    const file = p.jobs.keeping.outgoing("decisions")
    if (!isFile(file)) throw new Error("no file")
    const read = parseDecisions(file.json)
    if (!read.ok) throw new Error(JSON.stringify(read))
    expect(read.value.messages).toHaveLength(2)
    expect(read.value.messages).toContainEqual({
      id: second.id,
      at: second.at,
      outcomeId: ASK,
      asks: "Second",
    })
    p.jobs.keeping.filed("decisions", file)
    expect(p.jobs.keeping.outgoing("decisions")).toBeNull()
  })
})
