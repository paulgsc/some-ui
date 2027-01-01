import type { MailRun } from "@job-desk/mail-run"
import { mailRunFindings, parseMailRun, runName } from "@job-desk/mail-run"
import {
  type Coverage,
  type Listing,
  type Seen,
  coverage,
  listFrom,
  MAX_OLDER_PER_RUN,
  MAX_UNREAD_PER_RUN,
  type Older,
  olderCoverage,
  olderFrom,
  olderReached,
  parseListing,
  parseSeen,
  reachedBy,
  seenFileName,
  seenFindings,
  startFrom,
} from "@job-desk/seen"
import { describe, expect, it } from "vitest"

const START = "2027-01-04"
type Is = Seen["entries"][number]["is"]

/** A list written at `at` by the check that began on the hour. */
const list = (
  at: string,
  entries: Readonly<Record<string, Is>>,
  startedAt = `${at.slice(0, 14)}00:00Z`
): Seen => {
  const parsed = parseSeen(
    JSON.stringify({
      schema: "some-ui.routine-run/1",
      routine: "mailseen",
      startedAt,
      at,
      entries: Object.entries(entries).map(([id, is]) => ({
        id,
        is,
        by: "opened",
      })),
    })
  )
  if (!parsed.ok) throw new Error(parsed.problem)
  return parsed.value
}

/** An inbox of one-message threads, `[id, day]` each, listed whole, `size` a page. */
const inbox = (
  messages: ReadonlyArray<readonly [string, string]>,
  { from = START, size = 2 }: { from?: string; size?: number } = {}
): Listing => {
  const pages: Array<Listing["pages"][number]> = []
  for (let i = 0; i === 0 || i < messages.length; i += size) {
    pages.push({
      asked: i === 0 ? null : `t${String(i)}`,
      next: i + size < messages.length ? `t${String(i + size)}` : null,
      threads: messages.slice(i, i + size).map(([id, on]) => ({
        id: `thread-${id}`,
        count: 1,
        messages: [{ id, on, inbox: true }],
      })),
    })
  }
  const parsed = parseListing(JSON.stringify({ from, pages }))
  if (!parsed.ok) throw new Error(parsed.problem)
  return parsed.value
}

const MAIL = [
  ["a5", "2027-01-06"],
  ["a4", "2027-01-05"],
  ["a3", "2027-01-05"],
  ["a2", "2027-01-04"],
  ["a1", "2027-01-04"],
] as const
const left = (listing: Listing, ...lists: ReadonlyArray<Seen>): Coverage =>
  coverage(listing, { start: START, from: listing.from }, lists)

describe("what of the inbox is still unread (#4553)", () => {
  it("is every message no list has settled, oldest first", () => {
    expect(left(inbox(MAIL))).toEqual({
      problems: [],
      unread: ["a1", "a2", "a3", "a4", "a5"],
      later: 0,
      unreadSince: "2027-01-04",
    })
    const all = list("2027-01-06T15:10:00Z", {
      a1: "asks",
      a2: "nothing-to-do",
      a3: "unrelated",
      a4: "unsure",
      a5: "asks",
    })
    expect(left(inbox(MAIL), all)).toMatchObject({
      unread: [],
      unreadSince: null,
    })
    expect(left(inbox([]))).toMatchObject({ problems: [], unread: [] })
  })

  it("leaves the rest of a check that stopped halfway, and what it couldn't read", () => {
    const half = list("2027-01-06T15:10:00Z", { a1: "asks", a2: "failed" })
    expect(left(inbox(MAIL), half)).toMatchObject({
      unread: ["a2", "a3", "a4", "a5"],
      unreadSince: "2027-01-04",
    })
    // Read again, it is settled, whichever list is read first; one that fails
    // after being settled is read again too.
    const again = list("2027-01-06T20:10:00Z", { a2: "unrelated" })
    for (const lists of [
      [half, again],
      [again, half],
    ]) {
      expect(left(inbox(MAIL), ...lists).unread).toEqual(["a3", "a4", "a5"])
    }
    const later = list("2027-01-06T21:10:00Z", { a2: "failed" })
    expect(left(inbox(MAIL), later, again, half).unread).toContain("a2")
    // Of the same second, a settled one stands.
    const tied = list("2027-01-06T21:10:00Z", { a2: "asks" })
    for (const lists of [
      [later, tied],
      [tied, later],
    ]) {
      expect(left(inbox(MAIL), ...lists).unread).not.toContain("a2")
    }
  })

  it("counts a page or a message that came twice once, and one of mine in a thread never", () => {
    const listing = inbox(MAIL)
    const [first] = listing.pages
    if (first === undefined) throw new Error("no page")
    const twice = {
      ...listing,
      pages: [
        { ...first, next: "again" },
        { ...first, asked: "again", next: null },
      ],
    }
    expect(left(twice)).toMatchObject({ problems: [], unread: ["a4", "a5"] })
    const [thread] = first.threads
    if (thread === undefined) throw new Error("no thread")
    const mine = {
      ...listing,
      pages: [
        {
          asked: null,
          next: null,
          threads: [
            {
              ...thread,
              count: 3,
              messages: [
                ...thread.messages,
                { id: "b1", on: "2027-01-06", inbox: false },
                // From before this began: never reviewed, and never unread.
                { id: "b2", on: "2027-01-03", inbox: true },
              ],
            },
          ],
        },
      ],
    }
    expect(left(mine).unread).toEqual(["a5"])
  })

  it("says what keeps a listing from being whole, and then clears no day", () => {
    const listing = inbox(MAIL)
    const [one, two, three] = listing.pages
    if (one === undefined || two === undefined || three === undefined)
      throw new Error("three pages")
    const settled = list("2027-01-06T15:10:00Z", {
      a1: "asks",
      a2: "asks",
      a3: "asks",
      a4: "asks",
      a5: "asks",
    })
    const [thread] = one.threads
    if (thread === undefined) throw new Error("no thread")
    const more = { ...one, threads: [{ ...thread, count: 2 }] }
    for (const [pages, says] of [
      [[one, three], /Page 2 doesn't follow/],
      [[two, three], /Page 1 doesn't follow/],
      [[one, two], /a page after the last/],
      [[], /No page/],
      [[more, two, three], /has more messages/],
    ] as const) {
      const { problems, unreadSince } = left(
        { ...listing, pages: [...pages] },
        settled
      )
      expect([problems, unreadSince]).toEqual([
        [expect.stringMatching(says)],
        START,
      ])
    }
    const late = { ...listing, from: "2027-01-05" }
    expect(
      coverage(late, { start: START, from: START }, [settled]).problems
    ).toHaveLength(1)
    // A message told twice is not two of its thread.
    const [message] = thread.messages
    if (message === undefined) throw new Error("no message")
    const same = {
      ...one,
      threads: [{ ...thread, count: 2, messages: [message, message] }],
    }
    expect(
      left({ ...listing, pages: [same, two, three] }).problems
    ).toHaveLength(1)
    // Nor is the first page of another search the one after the last.
    const other = { ...one, asked: "t9", next: null }
    expect(
      left({ ...listing, pages: [{ ...one, next: null }, other] }).problems
    ).toHaveLength(1)
  })

  it("meets one that reached the inbox late, though its day is before the listing's", () => {
    const from = "2027-01-06"
    const thread = {
      id: "t",
      count: 2,
      messages: [
        { id: "c1", on: "2027-01-05", inbox: true },
        { id: "c2", on: "2027-01-19", inbox: true },
      ],
    }
    const listing = {
      from,
      pages: [{ asked: null, next: null, threads: [thread] }],
    }
    expect(coverage(listing, { start: START, from }, []).unread).toEqual([
      "c1",
      "c2",
    ])
  })

  it("reads the oldest first when there are too many for one check", () => {
    const many = Array.from(
      { length: MAX_UNREAD_PER_RUN + 3 },
      (_, i) => [(4096 + i).toString(16), "2027-01-05"] as const
    )
    const { unread, later } = left(
      inbox([...many, ["f1", "2027-01-04"]], { size: 50 })
    )
    expect([unread.length, unread[0], later]).toEqual([
      MAX_UNREAD_PER_RUN,
      "f1",
      4,
    ])
  })
})

describe("mail from before the start day, read once (C3220)", () => {
  const OLDER = "2026-12-10"
  const listing = inbox(
    [
      // Gmail's midnight may not be mine, so a day too many is listed.
      ["a1", START],
      ["d3", "2027-01-03"],
      ["d2", "2026-12-20"],
      ["d1", OLDER],
      ["d0", "2026-12-09"],
    ],
    { from: OLDER }
  )
  const told = (
    lists: ReadonlyArray<Seen>,
    { of = listing, isNewLeft = false } = {}
  ): Older =>
    olderCoverage(of, { start: START, older: OLDER, isNewLeft }, lists)

  it("is what no list has settled from its day to the start, oldest first, and waits for the new", () => {
    expect(told([])).toEqual({
      problems: [],
      older: ["d1", "d2", "d3"],
      olderLeft: 3,
    })
    expect(told([], { isNewLeft: true })).toMatchObject({
      older: [],
      olderLeft: 3,
    })
  })

  it("is finished once each is settled, as unsure too, and one that failed is read again", () => {
    const first = list("2027-01-06T15:10:00Z", {
      d1: "asks",
      d2: "unsure",
      d3: "failed",
    })
    expect(told([first])).toMatchObject({ older: ["d3"], olderLeft: 1 })
    const again = list("2027-01-06T20:10:00Z", { d3: "unsure" })
    expect(told([first, again])).toMatchObject({ older: [], olderLeft: 0 })
  })

  it("is read a few at a time, and never said to be finished by half a listing", () => {
    const many = Array.from(
      { length: MAX_OLDER_PER_RUN + 2 },
      (_, i) => [(8192 + i).toString(16), OLDER] as const
    )
    const { older, olderLeft } = told([], {
      of: inbox(many, { from: OLDER, size: 50 }),
    })
    expect([older.length, olderLeft]).toEqual([
      MAX_OLDER_PER_RUN,
      MAX_OLDER_PER_RUN + 2,
    ])
    const half = { ...listing, pages: listing.pages.slice(0, 1) }
    expect(told([], { of: half })).toMatchObject({
      problems: [expect.stringMatching(/a page after the last/)],
      olderLeft: null,
    })
    expect(told([], { of: inbox([], { from: START }) }).problems).toHaveLength(
      1
    )
  })

  it("adds to the record only those this check came to, each once, moved since or not", () => {
    const [page] = listing.pages
    if (page === undefined) throw new Error("no page")
    const twice = {
      ...listing,
      pages: [...listing.pages, page].map((p) => ({
        ...p,
        threads: p.threads.map((t) => ({
          ...t,
          messages: t.messages.map((m) => ({ ...m, inbox: false })),
        })),
      })),
    }
    const lists = [
      list("2027-01-05T15:10:00Z", { d2: "asks" }),
      list("2027-01-06T15:10:00Z", { a1: "asks", d1: "asks", d3: "failed" }),
    ]
    const of = (startedAt: string): number =>
      olderReached(twice, START, lists, startedAt)
    expect([of("2027-01-06T15:00:00Z"), of("2027-01-05T15:00:00Z")]).toEqual([
      2, 1,
    ])
  })

  it("starts from the day its line holds, and from none for any other word", () => {
    const from = (word: string): string | null =>
      olderFrom(`a\n**Older mail from: ${word}.**\nb`)
    expect(from(OLDER)).toBe(OLDER)
    for (const word of ["off", "on", "2026-12-32", "2026-12-1", ""])
      expect(from(word)).toBeNull()
    for (const [before, after] of [
      ["Say ", ""],
      ["", " here"],
    ])
      expect(
        olderFrom(`${before ?? ""}**Older mail from: ${OLDER}.**${after ?? ""}`)
      ).toBeNull()
    expect(startFrom(`**Start day: ${START}.**`)).toBe(START)
    expect(startFrom("**Start day: soon.**")).toBeNull()
  })
})

const RUN = {
  schema: "some-ui.routine-run/1",
  routine: "mail",
  startedAt: "2027-01-20T15:00:00Z",
  finishedAt: "2027-01-20T15:20:00Z",
  outcome: "partly",
  why: "out-of-time",
  found: 5,
  reached: 4,
  classes: { waits: 1, "nothing-to-do": 2 },
  unsettled: 1,
  unreadSince: "2027-01-19",
  trash: { planned: 4, held: 1, tried: 3, seen: 1, refused: 1, unknown: 1 },
} as const satisfies MailRun

describe("the day a check lists from", () => {
  const from = (...runs: ReadonlyArray<Partial<MailRun>>): string =>
    listFrom(
      START,
      runs.map((r) => ({ ...RUN, ...r }))
    )
  it("is two weeks before the last that listed, or where it left something unread, never before the start", () => {
    // The last began on Jan 20.
    expect(from()).toBe(START)
    expect(from({ unreadSince: null })).toBe("2027-01-06")
    expect(from({ unreadSince: "2027-01-19" })).toBe("2027-01-06")
    expect(from({ unreadSince: "2027-01-05" })).toBe("2027-01-05")
    expect(from({ unreadSince: "2026-12-30" })).toBe(START)
    // By my own day, not UTC's.
    const evening = { startedAt: "2027-01-24T03:00:00Z", unreadSince: null }
    expect(from(evening)).toBe("2027-01-09")
    // The last by when it began, whichever is read first; one that never
    // listed the inbox says nothing, one that found none does.
    const old = { unreadSince: "2027-01-05" }
    expect([from(old, evening), from(evening, old)]).toEqual([
      "2027-01-09",
      "2027-01-09",
    ])
    expect(from(old, { ...evening, found: null })).toBe("2027-01-05")
    expect(from(old, { ...evening, found: 0 })).toBe("2027-01-09")
  })
})

describe("what a check reached", () => {
  it("counts its own lists alone, each message once, and no kind apart (C1896)", () => {
    const startedAt = "2027-01-06T15:00:00Z"
    expect(
      reachedBy(
        [
          list("2027-01-06T15:10:00Z", {
            a1: "asks",
            a2: "nothing-to-do",
            a3: "failed",
          }),
          list("2027-01-06T15:20:00Z", {
            a3: "unrelated",
            a4: "unsure",
            a5: "failed",
          }),
          list("2027-01-05T15:20:00Z", { b1: "asks" }),
        ],
        startedAt
      )
    ).toEqual({
      reached: 5,
      classes: { waits: 1, "nothing-to-do": 2 },
      unsettled: 2,
    })
  })
})

describe("a list of settled messages (C3093)", () => {
  const good = list("2027-01-06T15:10:00Z", { a1: "asks", a2: "unsure" })
  it("is named for when it was written, and holds each message once", () => {
    const name = "run-mailseen-20270106T151000Z.json"
    expect(seenFileName(good.at)).toBe(name)
    expect(seenFindings(good, name)).toEqual([])
    expect(seenFindings(good, "run-mailseen-20270106T151001Z.json")).toEqual([
      `The file must be named ${name}.`,
    ])
    const [first] = good.entries
    if (first === undefined) throw new Error("no entry")
    for (const bad of [
      { ...good, entries: [first, first] },
      { ...good, startedAt: "2027-01-06T15:10:01Z" },
      ...(["asks", "nothing-to-do", "unsure", "failed"] as const).map((is) => ({
        ...good,
        entries: [{ ...first, is, by: "listing" as const }],
      })),
    ]) {
      expect(seenFindings(bad, name)).toHaveLength(1)
    }
    expect(
      seenFindings(
        {
          ...good,
          startedAt: good.at,
          entries: [{ id: "a1", is: "unrelated", by: "listing" }],
        },
        name
      )
    ).toEqual([])
  })

  it("has no place for anything of a message, nor a class that tells a rejection", () => {
    const entry = { id: "a1", is: "asks", by: "opened" }
    for (const entries of [
      [{ ...entry, subject: "Hello" }],
      [{ ...entry, is: "rejected" }],
      [{ ...entry, id: "someone@acme.example" }],
      [],
      Array.from({ length: 201 }, (_, i) => ({ ...entry, id: i.toString(16) })),
    ]) {
      expect(parseSeen(JSON.stringify({ ...good, entries })).ok).toBe(false)
    }
    expect(parseSeen(JSON.stringify({ ...good, company: "Acme" })).ok).toBe(
      false
    )
  })
})

describe("a mail check's run record (#4554)", () => {
  const name = "run-mail-20270120T150000Z.json"
  const found = (part: Partial<MailRun>): ReadonlyArray<string> =>
    mailRunFindings({ ...RUN, ...part }, name)
  const DONE = {
    outcome: "done",
    why: null,
    found: 4,
    unreadSince: null,
  } as const

  const NONE = {
    outcome: "stopped",
    why: "off",
    found: null,
    reached: 0,
    classes: { waits: 0, "nothing-to-do": 0 },
    unsettled: 0,
    unreadSince: null,
    trash: { planned: 0, held: 0, tried: 0, seen: 0, refused: 0, unknown: 0 },
  } as const

  it("says a whole run, a part of one, one that stopped and one that is off", () => {
    expect(found({})).toEqual([])
    expect(found(DONE)).toEqual([])
    for (const why of ["off", "no-mail", "no-index", "waiting-files"] as const)
      expect(found({ ...NONE, why })).toEqual([])
    // One that found nothing to read, in no time, and one that read all but failed at some.
    expect(
      found({
        ...NONE,
        outcome: "done",
        why: null,
        found: 0,
        finishedAt: RUN.startedAt,
      })
    ).toEqual([])
    expect(found({ found: 4, why: null })).toEqual([])
    const start = {
      schema: RUN.schema,
      routine: "mailstart",
      startedAt: RUN.startedAt,
    } as const
    expect(parseMailRun(JSON.stringify(start))).toEqual({
      ok: true,
      value: start,
    })
    expect(
      mailRunFindings(start, "run-mailstart-20270120T150000Z.json")
    ).toEqual([])
    expect(mailRunFindings(start, name)).toHaveLength(1)
    expect(runName("mail", RUN.startedAt)).toBe(name)
  })

  it("refuses one whose numbers don't add up, or that says more than was done", () => {
    const { trash } = RUN
    for (const part of [
      { finishedAt: "2027-01-20T14:59:59Z" },
      { reached: 5 },
      { found: 3 },
      { found: null },
      { trash: { ...trash, held: 0 } },
      { trash: { ...trash, seen: 2 } },
      { unreadSince: null },
      { unreadSince: "2027-01-21" },
      { why: "off" as const },
      { ...DONE, unreadSince: "2027-01-19" },
      { ...DONE, found: 5 },
      { ...DONE, why: "out-of-time" as const },
      { ...DONE, outcome: "partly" as const },
      { ...NONE, why: null },
      { ...NONE, why: "out-of-time" as const },
      { ...NONE, found: 0 },
      { ...NONE, unreadSince: "2027-01-19" },
      { ...NONE, trash: { ...NONE.trash, planned: 1, held: 1 } },
    ]) {
      expect([part, found(part)]).toEqual([part, [expect.any(String)]])
    }
    expect(mailRunFindings(RUN, "run-mail-20270120T150001Z.json")).toEqual([
      `The file must be named ${name}.`,
    ])
  })

  it("has no place for words of its own, nor for a count of rejections (C1896)", () => {
    for (const part of [
      { note: "all fine" },
      { classes: { ...RUN.classes, rejected: 1 } },
      { why: "Acme never answered" },
      { why: "tired" },
      { found: -1 },
      { startedAt: "2027-01-20T15:00:00.500Z" },
    ]) {
      expect(parseMailRun(JSON.stringify({ ...RUN, ...part })).ok).toBe(false)
    }
    expect(parseMailRun(JSON.stringify(RUN)).ok).toBe(true)
  })
})
