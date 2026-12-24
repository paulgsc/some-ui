// @vitest-environment node
/**
 * Reading a day's reflections from a fake Jobs mailbox and a fake host for
 * the published readings (RR40, #4156): only what is due is looked for, the
 * newest hearing of it is the one used, and no published file, or none that
 * reads, still leaves the reflection to reply to.
 */
import { answerName } from "@rust-rounds/lib/monday/answer"
import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { sha256Hex } from "@some-ui/core-utils"
import type { Mailbox } from "@some-ui/video-render/node"
import { afterEach, describe, expect, it, vi } from "vitest"

import { readDay } from "."

const { id: WEEK, tickets } = TALLOWBROOK_WEEK_FILE
const TICKET = tickets[0]?.id ?? ""
const NOW = new Date("2027-01-13T14:10:00Z")
const DUE = {
  now: NOW,
  takes: "due",
  rustcRuns: () => Promise.resolve(),
} as const
const REF = `${WEEK}:${TICKET}:reading:1:2027-01-12T17:00:00.000Z`

const stamp = (n: number): string => `rust-20270112T17000000${n}Z`

const asked = (n: number, over: object = {}): [string, unknown] => [
  `${stamp(n)}.prompt.json`,
  {
    schema: "some-ui.rust-ask/1",
    prompt: stamp(n),
    ask: "reading",
    due: "2027-01-13T14:00:00Z",
    ref: REF,
    ...over,
  },
]

const heard = (name: string, ref: string, text: string): [string, unknown] => [
  `transcript-${name}.json`,
  {
    schema: "some-ui.voice-transcript/1",
    note: name.replace(/-\d+$/, ""),
    of: "rust-round",
    ref,
    at: "2027-01-12T17:00:20.000Z",
    text,
  },
]

const FOLDERS: Record<string, ReadonlyArray<[string, unknown]>> = {
  prompt: [
    asked(1),
    asked(2, {
      due: "2027-01-14T14:00:00Z",
      ref: `${WEEK}:${TICKET}:reading:2:x`,
    }),
    asked(3),
    ["drama-20270112T170000001Z.prompt.json", {}],
  ],
  brief: [
    [
      `rust-week-${WEEK}.json`,
      {
        ...TALLOWBROOK_WEEK_FILE,
        tickets: tickets.map((ticket) => ({
          ...ticket,
          readings: [
            {
              for: { kind: "ticket" },
              source: "std",
              what: "One",
              part: "The start",
              why: "It's what the options rest on.",
              minutes: 1,
              url: "https://doc.rust-lang.org/std/",
              chapter: "c-1",
            },
          ],
        })),
      },
    ],
    [answerName(stamp(3)), {}],
    ["digest-2027-01-12.json", {}],
  ],
  transcript: [
    heard("old-1", "2026-w46:QM-311", "Another week's."),
    heard("a-1", REF, "Misheard."),
    heard("a-2", REF, "So a borrow ends at its last use?"),
    heard("later-1", "2027-w02:RR-101", "An answer."),
  ],
}

/** What was read, as it is published. */
const CHAPTER = {
  id: "c-1",
  what: "One",
  passage: [{ kind: "text", text: "Words.", depth: 0 }],
  credit: "Whose.",
  url: "https://doc.rust-lang.org/std/",
  plain: ["Plainly."],
}

/** Which items were read, by folder and name. */
const read: Array<string> = []

const mailboxOf = (folders: typeof FOLDERS): Mailbox => ({
  url: "https://mailbox.test",
  token: "t",
  fetch: async (url): Promise<Response> => {
    const { pathname, searchParams } = new URL(url)
    const [, , folder = "", , name] = pathname.split("/")
    const items = folders[folder] ?? []
    if (name === undefined) {
      const after = Number(searchParams.get("after"))
      return Response.json({
        items: await Promise.all(
          items.map(async ([item, body], i) => ({
            seq: i + 1,
            name: item,
            putAt: item.includes("restored")
              ? "2026-11-20T00:00:00.000Z"
              : `2027-01-${10 + i}T00:00:00.000Z`,
            sha256: await sha256Hex(
              new TextEncoder().encode(JSON.stringify(body)).buffer
            ),
          }))
        ).then((all) => all.filter(({ seq }) => seq > after)),
      })
    }
    read.push(`${folder}/${decodeURIComponent(name)}`)
    const body = items.find(([item]) => item === decodeURIComponent(name))?.[1]
    return Response.json(body)
  },
})
const mailbox = mailboxOf(FOLDERS)

describe("reading a day's reflections", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    read.length = 0
  })

  it("finds the newest hearing of each due one, and what was read", async () => {
    const host = vi.fn((url: string) => {
      expect(url).toMatch(new RegExp(`/rust-readings/${WEEK}\\.json$`))
      return Promise.resolve(
        Response.json({
          schema: "some-ui.rust-readings/1",
          week: WEEK,
          chapters: [CHAPTER],
        })
      )
    })
    vi.stubGlobal("fetch", host)
    const day = await readDay(mailbox, DUE)
    expect(day.due).toMatchObject([
      {
        ask: stamp(1),
        reading: { what: "One", chapter: CHAPTER },
        said: "So a borrow ends at its last use?",
      },
    ])
    expect(day).toMatchObject({ refused: [], waiting: [], later: 1 })
    expect(host).toHaveBeenCalledOnce()
    // Newest first, and no further back than it has to.
    expect(read.filter((each) => each.startsWith("transcript/"))).toEqual([
      "transcript/transcript-later-1.json",
      "transcript/transcript-a-2.json",
    ])
    expect(read).not.toContain("brief/digest-2027-01-12.json")
  })

  it("looks for one not heard yet no further back than the day before it was said", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("no")))
    const late = `${WEEK}:${TICKET}:reading:1:2027-01-13T12:30:00.000Z`
    const { waiting } = await readDay(
      mailboxOf({ ...FOLDERS, prompt: [asked(1, { ref: late })] }),
      DUE
    )
    expect(waiting).toHaveLength(1)
    // Put on the 13th; the one before it, on the 12th, is not looked at.
    expect(read.filter((each) => each.startsWith("transcript/"))).toEqual([
      "transcript/transcript-later-1.json",
    ])
  })

  it("finds one past a transcript put back from the archive, and takes the chapter a second ask gives", async () => {
    const file = {
      schema: "some-ui.rust-readings/1",
      week: WEEK,
      chapters: [CHAPTER],
    }
    vi.stubGlobal(
      "fetch",
      vi
        .fn<() => Promise<Response>>()
        .mockRejectedValueOnce(new TypeError("fetch failed"))
        .mockResolvedValueOnce(Response.json(file))
    )
    const { due } = await readDay(
      mailboxOf({
        ...FOLDERS,
        transcript: [
          ...(FOLDERS["transcript"] ?? []),
          heard("restored-1", "2026-w47:QM-311", "From long ago."),
        ],
      }),
      DUE
    )
    expect(due).toMatchObject([
      {
        said: "So a borrow ends at its last use?",
        reading: { chapter: CHAPTER },
      },
    ])
    expect(read).not.toContain("transcript/transcript-restored-1.json")
  })

  it("answers the last hearing of one, whatever order its hearings are listed in (RPL1)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("no")))
    const orders = (of: ReadonlyArray<number>): Array<Array<number>> =>
      of.length === 0
        ? [[]]
        : of.flatMap((n) =>
            orders(of.filter((each) => each !== n)).map((rest) => [n, ...rest])
          )
    for (const hearings of [[1], [2, 10], [1, 2, 10], [1, 2, 9, 10]])
      for (const order of orders(hearings)) {
        const { due } = await readDay(
          mailboxOf({
            ...FOLDERS,
            transcript: [
              ...[1, 2, 3].map((n) =>
                heard(`other-${n}`, "2027-w02:RR-101", "Another's.")
              ),
              ...order.map((n) => heard(`a-${n}`, REF, `Hearing ${n}.`)),
            ],
          }),
          DUE
        )
        expect(
          due.map(({ said }) => said),
          order.join()
        ).toEqual([`Hearing ${Math.max(...hearings)}.`])
      }
  })

  it("still leaves it to reply to when the published file isn't there, or can't be reached", async () => {
    const host = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response("404", { status: 404 }))
      .mockRejectedValueOnce(new TypeError("fetch failed"))
    vi.stubGlobal("fetch", host)
    const { due } = await readDay(mailbox, DUE)
    expect(due.map(({ reading }) => reading.chapter)).toEqual([null])
    expect(host).toHaveBeenCalledTimes(2)
  })

  it("takes up every open one on Monday, due or not (C2757)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("no")))
    const early = mailboxOf({
      ...FOLDERS,
      prompt: [asked(2, { due: "2027-01-14T14:00:00Z" })],
    })
    expect(await readDay(early, DUE)).toMatchObject({ due: [], later: 1 })
    expect(await readDay(early, { ...DUE, takes: "every" })).toMatchObject({
      due: [{ ask: stamp(2) }],
      later: 0,
    })
  })

  it("replies to none and refuses none where a program can't run (C2757)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("no")))
    const rustcRuns = vi.fn().mockRejectedValue(new Error("nothing was run"))
    const on = (n: number): Mailbox =>
      mailboxOf({
        ...FOLDERS,
        prompt: [
          asked(1, { ref: REF.replace("reading:1", `reading:${n}`) }),
          asked(2),
        ],
      })
    // One to reply to, and one that would be refused for its missing reading.
    for (const n of [1, 9])
      for (const takes of ["due", "every"] as const)
        await expect(
          readDay(on(n), { ...DUE, takes, rustcRuns })
        ).rejects.toThrow("nothing was run")
    // With none to take up, rustc isn't asked for.
    rustcRuns.mockClear()
    expect(
      await readDay(mailboxOf({ ...FOLDERS, prompt: [asked(3)] }), {
        ...DUE,
        takes: "every",
        rustcRuns,
      })
    ).toMatchObject({ due: [], refused: [], waiting: [] })
    expect(rustcRuns).not.toHaveBeenCalled()
  })
})
