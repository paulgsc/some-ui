/**
 * @vitest-environment node
 *
 * SNH1 (#4387): a soundbite's record home already holds is counted as home's,
 * whatever marks it has been given since, against a home that keeps a record
 * once and refuses other bytes under its id, as paulgsc/server's
 * `study_note_repo::put` does.
 */
import { createHash } from "node:crypto"
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { jsonOf } from "@some-ui/core-utils"
import type { Soundbite } from "@some-ui/soundbites"
import { describe, expect, it } from "vitest"

import { noAnswer } from "@/test-support/no-answer"
import { emptyLogReport } from "@/lib/home-link/leetype-log"
import { notesOf, sendNotes } from "@/lib/home-link/notes"

const BITE: Soundbite = {
  id: "b1",
  recordedAt: "2026-12-24T08:30:00.000Z",
  durationMs: 5_000,
  mimeType: "audio/webm",
  bytes: 4,
  context: {
    source: "direct",
    lastSessionAt: null,
    openSessions: 0,
    timeZone: "UTC",
  },
}

/** What a soundbite is given after it is kept. */
const MARKED = {
  none: {},
  "set aside": {
    standing: "set-aside",
    setAsideAt: "2026-12-24T09:00:00.000Z",
  },
  redone: { standing: "earlier" },
  "deleted on home": { deletedAt: "2026-12-24T09:00:00.000Z" },
  "left for home": { onHome: true },
} as const satisfies Record<string, Partial<Soundbite>>

/** A home that keeps each record once; `reads`: how it answers the read of them. */
function home(
  reads: "gives" | "no answer" | "unreadable" | 401 | 404 | 429 | 500 = "gives"
): {
  readonly send: HomeCall
  readonly kept: Map<string, string>
  readonly asked: Array<string>
  /** Home stores the next record, and its answer never comes. */
  loseNext: () => void
} {
  const kept = new Map<string, string>()
  const asked: Array<string> = []
  let lose = false
  return {
    kept,
    asked,
    loseNext: (): void => {
      lose = true
    },
    send: (method, path, body): Promise<HomeAnswer> => {
      asked.push(`${method} ${path}`)
      if (method === "GET") {
        if (reads === "no answer") return Promise.reject(noAnswer())
        if (typeof reads === "number")
          return Promise.resolve({ status: reads, body: "" })
        if (reads === "unreadable")
          return Promise.resolve({ status: 200, body: "<html>" })
        const notes = [...kept].map(([at, text]) => ({
          id: decodeURIComponent(at.split("/").at(-1) ?? ""),
          note: jsonOf(text),
        }))
        return Promise.resolve({ status: 200, body: JSON.stringify({ notes }) })
      }
      const text = typeof body === "string" ? body : ""
      const had = kept.get(path)
      if (had !== undefined && had !== text)
        return Promise.resolve({ status: 409, body: "{}" })
      kept.set(path, text)
      if (lose) {
        lose = false
        return Promise.reject(noAnswer())
      }
      const sha256 = createHash("sha256").update(text).digest("hex")
      return Promise.resolve({
        status: 200,
        body: JSON.stringify({ change: "added", note: { sha256 } }),
      })
    },
  }
}

/** One run of the lane: what it counted, and what it remembers home holds. */
async function run(
  send: HomeCall,
  bites: ReadonlyArray<Soundbite>
): Promise<{
  readonly report: ReturnType<typeof emptyLogReport>
  readonly held: ReadonlyArray<string>
}> {
  const report = emptyLogReport()
  const held: Array<string> = []
  await sendNotes(notesOf(bites, []), send, report, (key) => held.push(key))
  return { report, held }
}

const MARKS = [
  "none",
  "set aside",
  "redone",
  "deleted on home",
  "left for home",
] as const satisfies ReadonlyArray<keyof typeof MARKED>

describe("SNH1: a soundbite's record home holds is counted home's", () => {
  // Paired afresh, this phone remembers nothing of what home took; with the
  // answer lost, it never heard it.
  it.each(
    ["its answer lost", "paired afresh"].flatMap((how) =>
      MARKS.flatMap((first) => MARKS.map((then) => ({ how, first, then })))
    )
  )("$how, sent $first, sent again $then", async ({ how, first, then }) => {
    const at = home()
    if (how === "its answer lost") at.loseNext()
    await run(at.send, [{ ...BITE, ...MARKED[first] }])
    const before = new Map(at.kept)

    const { report, held } = await run(at.send, [{ ...BITE, ...MARKED[then] }])
    expect(held).toEqual(["soundbite:b1"])
    expect(report).toMatchObject({ held: 1, refused: 0, unreachable: false })
    // Home keeps what it was first sent.
    expect(at.kept).toEqual(before)
  })

  it.each([
    { durationMs: 6_000 },
    { context: { ...BITE.context, openSessions: 1 } },
    { more: "a later build's field" },
  ])("stays refused where home's doesn't say %o", async (other) => {
    const at = home()
    await run(at.send, [BITE])
    const { report, held } = await run(at.send, [
      { ...BITE, ...MARKED.redone, ...other },
    ])
    expect(held).toEqual([])
    expect(report).toMatchObject({ held: 0, refused: 1 })
  })

  it.each([404, 500, "unreadable"] as const)(
    "stays refused, and holds back none after it, where home's records can't be read: %s",
    async (reads) => {
      const at = home(reads)
      await run(at.send, [BITE])
      const { report, held } = await run(at.send, [
        { ...BITE, ...MARKED.redone },
        { ...BITE, id: "b2" },
      ])
      expect(held).toEqual(["soundbite:b2"])
      expect(report).toMatchObject({ held: 1, refused: 1 })
    }
  )

  it.each([
    ["no answer", { unreachable: true }],
    [429, { unreachable: true }],
    [401, { forgotten: true }],
  ] as const)("ends the run at the read: %s", async (reads, ended) => {
    const at = home(reads)
    await run(at.send, [BITE])
    const { report, held } = await run(at.send, [
      { ...BITE, ...MARKED.redone },
      { ...BITE, id: "b2" },
    ])
    expect(held).toEqual([])
    expect(report).toMatchObject({ refused: 0, ...ended })
  })

  it("stays refused where home's list leaves it out, past its newest", async () => {
    const at = home()
    await run(at.send, [BITE])
    const { report, held } = await run(
      (method, path, body) =>
        method === "GET"
          ? Promise.resolve({ status: 200, body: '{"notes":[]}' })
          : at.send(method, path, body),
      [{ ...BITE, ...MARKED.redone }]
    )
    expect(held).toEqual([])
    expect(report).toMatchObject({ held: 0, refused: 1 })
  })

  it("asks nothing more of home for a LeetType answer it refused", async () => {
    const at = home()
    const answer = { kind: "leetype", id: "b1", body: BITE } as const
    const held: Array<string> = []
    const report = emptyLogReport()
    const hear = (key: string): number => held.push(key)
    await sendNotes([answer], at.send, report, hear)
    await sendNotes(
      [{ ...answer, body: { ...BITE, ...MARKED.redone } }],
      at.send,
      report,
      hear
    )
    expect(held).toEqual(["leetype:b1"])
    expect(report.refused).toBe(1)
    expect(at.asked.some((ask) => ask.startsWith("GET"))).toBe(false)
  })

  it("reads home's records once a run, and only when home refused one", async () => {
    const at = home()
    const bites = [BITE, { ...BITE, id: "b2" }]
    await run(at.send, bites)
    expect(at.asked.some((ask) => ask.startsWith("GET"))).toBe(false)
    const { held } = await run(
      at.send,
      bites.map((bite) => ({ ...bite, ...MARKED.redone }))
    )
    expect(held).toEqual(["soundbite:b1", "soundbite:b2"])
    expect(at.asked.filter((ask) => ask.startsWith("GET"))).toHaveLength(1)
  })
})
